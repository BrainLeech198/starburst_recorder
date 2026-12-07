import { CLOUD_SYNC_PART_SIZE_BYTES } from './cloudSyncClient'
import type {
  CompletedUpload,
  RecoverySlot,
  UploadRequest,
  UploadSession,
  UploadState,
} from './cloudSyncClient'
import { ALL_SECTIONS } from '@/features/diary/diaryBackup'
import { buildBackupZip } from '@/features/diary/diaryBackupArchive'
import type { BackupPayload, BackupSection } from '@/features/diary/diaryBackup'
import type { BackupZipFile } from '@/features/diary/diaryBackupArchive'

export interface CloudSnapshotUploadTransport {
  createUpload(request: UploadRequest): Promise<UploadSession>
  uploadPart(uploadId: string, partNumber: number, bytes: Uint8Array): Promise<unknown>
  getUpload(uploadId: string): Promise<UploadState>
  completeUpload(uploadId: string): Promise<CompletedUpload>
  cancelUpload(uploadId: string): Promise<void>
}

export interface CloudSnapshotUploadCheckpoint {
  owner: { accountId: string; deviceId: string }
  request: UploadRequest
  session: UploadSession
  archiveTime?: number
  /** Added ZIP envelope version; absent means this is a legacy upload and must resume byte-for-byte. */
  archiveMetadataVersion?: 1
  /** IDs only, so a resumed delta can re-read exactly the same outbox values. */
  changeIds?: string[]
}

export class CloudSnapshotUploadError extends Error {
  constructor(
    readonly code: 'checkpoint_not_saved' | 'archive_changed' | 'checkpoint_owner_mismatch' | 'upload_terminal' | 'upload_interrupted',
    readonly checkpoint?: CloudSnapshotUploadCheckpoint,
    readonly nextPart?: number,
    options?: ErrorOptions,
  ) {
    super(code, options)
    this.name = 'CloudSnapshotUploadError'
  }
}

export type BackupZipFactory = (() => BackupZipFile) & { archiveTime?: number; archiveMetadataVersion?: 1 }
export type SaveUploadCheckpoint = (checkpoint: CloudSnapshotUploadCheckpoint) => Promise<void>
export interface CloudSnapshotSourceState {
  sourceEpoch: number
  revision: number
}

/** Freeze backup metadata and ZIP entry timestamps so the two streaming passes are byte-identical. */
export function createCloudBackupArchiveFactory(
  payload: BackupPayload,
  kind = '云同步恢复点',
  sections: BackupSection[] = ALL_SECTIONS,
  archiveTime = new Date(),
  sourceState?: CloudSnapshotSourceState,
): BackupZipFactory {
  const fixedArchiveTime = new Date(archiveTime.getTime())
  if (
    !Number.isSafeInteger(fixedArchiveTime.getTime()) || fixedArchiveTime.getTime() < 0 ||
    (sourceState && (!Number.isSafeInteger(sourceState.sourceEpoch) || sourceState.sourceEpoch < 1 ||
      !Number.isSafeInteger(sourceState.revision) || sourceState.revision < 0 ||
      sourceState.revision >= Number.MAX_SAFE_INTEGER))
  ) {
    throw new TypeError('Invalid cloud snapshot source state')
  }
  const cloudMetadata = sourceState ? {
    format: 'starburst-cloud-sync-snapshot',
    version: 1,
    capturedAt: fixedArchiveTime.getTime(),
    sourceEpoch: sourceState.sourceEpoch,
    baseRevision: sourceState.revision,
    targetRevision: sourceState.revision + 1,
  } : undefined
  return Object.assign(
    () => buildBackupZip(payload, kind, sections, new Date(fixedArchiveTime.getTime()), cloudMetadata),
    {
      archiveTime: fixedArchiveTime.getTime(),
      ...(cloudMetadata ? { archiveMetadataVersion: 1 as const } : {}),
    },
  )
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const owned = new Uint8Array(new ArrayBuffer(bytes.byteLength))
  owned.set(bytes)
  const digest = await crypto.subtle.digest('SHA-256', owned)
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

/** Pack arbitrary ZIP writer chunks into the exact fixed part size required by the Worker. */
function* archiveParts(chunks: Iterable<Uint8Array>): Generator<Uint8Array> {
  let part = new Uint8Array(CLOUD_SYNC_PART_SIZE_BYTES)
  let used = 0
  for (const chunk of chunks) {
    let offset = 0
    while (offset < chunk.byteLength) {
      const copied = Math.min(part.byteLength - used, chunk.byteLength - offset)
      part.set(chunk.subarray(offset, offset + copied), used)
      used += copied
      offset += copied
      if (used === part.byteLength) {
        yield part
        part = new Uint8Array(CLOUD_SYNC_PART_SIZE_BYTES)
        used = 0
      }
    }
  }
  if (used > 0) yield part.slice(0, used)
}

async function describeArchive(createArchive: BackupZipFactory): Promise<Pick<UploadRequest, 'byteLength' | 'partSha256'>> {
  const partSha256: string[] = []
  let byteLength = 0
  for (const part of archiveParts(createArchive().chunks)) {
    byteLength += part.byteLength
    if (!Number.isSafeInteger(byteLength)) throw new Error('backup_archive_too_large')
    partSha256.push(await sha256Hex(part))
  }
  if (byteLength === 0) throw new Error('empty_backup_archive')
  return { byteLength, partSha256 }
}

function sameArchive(left: UploadRequest, right: UploadRequest): boolean {
  return left.byteLength === right.byteLength &&
    left.partSha256.length === right.partSha256.length &&
    left.partSha256.every((hash, index) => hash === right.partSha256[index])
}

async function sendParts(
  client: CloudSnapshotUploadTransport,
  checkpoint: CloudSnapshotUploadCheckpoint,
  createArchive: BackupZipFactory,
) {
  let partNumber = 0
  try {
    for (const part of archiveParts(createArchive().chunks)) {
      partNumber += 1
      const hash = await sha256Hex(part)
      if (hash !== checkpoint.request.partSha256[partNumber - 1]) {
        throw new CloudSnapshotUploadError('archive_changed', checkpoint, partNumber)
      }
      await client.uploadPart(checkpoint.session.uploadId, partNumber, part)
    }
    if (partNumber !== checkpoint.request.partSha256.length) {
      throw new CloudSnapshotUploadError('archive_changed', checkpoint, partNumber + 1)
    }
    return await client.completeUpload(checkpoint.session.uploadId)
  } catch (error) {
    if (error instanceof CloudSnapshotUploadError) throw error
    throw new CloudSnapshotUploadError('upload_interrupted', checkpoint, Math.max(1, partNumber), { cause: error })
  }
}

/**
 * Hash the deterministic archive first, persist the remote session checkpoint, then stream parts.
 * Only one 8 MiB part is held by this layer at a time; a failure is resumable with the checkpoint.
 */
export async function uploadCloudSnapshot(
  client: CloudSnapshotUploadTransport,
  owner: { accountId: string; deviceId: string },
  sourceState: { sourceEpoch: number; revision: number },
  slot: RecoverySlot,
  createArchive: BackupZipFactory,
  saveCheckpoint: SaveUploadCheckpoint,
  options: { archiveKind?: 'snapshot' | 'changes'; changeIds?: string[] } = {},
): Promise<CompletedUpload> {
  if (!owner.accountId.trim() || !owner.deviceId.trim()) {
    throw new CloudSnapshotUploadError('checkpoint_owner_mismatch')
  }
  const description = await describeArchive(createArchive)
  const request: UploadRequest = {
    ...(options.archiveKind === 'changes' ? { archiveKind: options.archiveKind } : {}),
    slot,
    sourceEpoch: sourceState.sourceEpoch,
    baseRevision: sourceState.revision,
    ...description,
  }
  const session = await client.createUpload(request)
  const checkpoint: CloudSnapshotUploadCheckpoint = {
    owner,
    request,
    session,
    ...(options.changeIds ? { changeIds: [...options.changeIds] } : {}),
    ...(createArchive.archiveTime === undefined ? {} : { archiveTime: createArchive.archiveTime }),
    ...(createArchive.archiveMetadataVersion === undefined ? {} : { archiveMetadataVersion: createArchive.archiveMetadataVersion }),
  }
  try {
    await saveCheckpoint(checkpoint)
  } catch (error) {
    try {
      await client.cancelUpload(session.uploadId)
    } catch {
      // The Worker expiry cleanup remains responsible if cancellation cannot be confirmed.
    }
    throw new CloudSnapshotUploadError('checkpoint_not_saved', checkpoint, undefined, { cause: error })
  }
  return sendParts(client, checkpoint, createArchive)
}

/** Resend all parts to the same session; the Worker makes identical part retries idempotent. */
export async function resumeCloudSnapshotUpload(
  client: CloudSnapshotUploadTransport,
  owner: { accountId: string; deviceId: string },
  checkpoint: CloudSnapshotUploadCheckpoint,
  createArchive: BackupZipFactory,
): Promise<CompletedUpload> {
  if (!owner.accountId.trim() || !owner.deviceId.trim()) {
    throw new CloudSnapshotUploadError('checkpoint_owner_mismatch', checkpoint)
  }
  if (checkpoint.owner.accountId !== owner.accountId || checkpoint.owner.deviceId !== owner.deviceId) {
    throw new CloudSnapshotUploadError('checkpoint_owner_mismatch', checkpoint)
  }
  const description = await describeArchive(createArchive)
  if (!sameArchive(checkpoint.request, { ...checkpoint.request, ...description })) {
    throw new CloudSnapshotUploadError('archive_changed', checkpoint)
  }
  const state = await client.getUpload(checkpoint.session.uploadId)
  if (state.status === 'failed' || state.status === 'aborted' || state.status === 'aborting') {
    throw new CloudSnapshotUploadError('upload_terminal', checkpoint)
  }
  return sendParts(client, checkpoint, createArchive)
}
