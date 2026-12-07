import { ALL_SECTIONS } from '@/features/diary/diaryBackup'
import type { BackupPayload } from '@/features/diary/diaryBackup'
import { buildBackupZip, readBackupZipStream } from '@/features/diary/diaryBackupArchive'
import type { BackupArchiveReadResult, BackupZipFile } from '@/features/diary/diaryBackupArchive'
import type { SaveOutcome } from '@/platform/saveFile'
import type { VerifiedSnapshotDownload } from './cloudSyncClient'

export interface CloudSnapshotDownloader {
  downloadSnapshot: (snapshotId: string) => Promise<VerifiedSnapshotDownload>
}

export class CloudRestoreGuardError extends Error {
  constructor(readonly code: 'invalid_cloud_archive' | 'invalid_cloud_data' | 'local_snapshot_canceled' | 'local_snapshot_unconfirmed') {
    super(code)
    this.name = 'CloudRestoreGuardError'
  }
}

export type ValidatedCloudBackup = BackupArchiveReadResult & { ok: true }
type ExternalSnapshotOutcome = Extract<SaveOutcome, { kind: 'downloaded' | 'shared' }>

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function cloudSnapshotMatchesServer(
  metadata: unknown,
  sourceEpoch: number,
  revision: number,
) {
  if (!isRecord(metadata)) return false
  return (
    metadata.format === 'starburst-cloud-sync-snapshot' &&
    metadata.version === 1 &&
    metadata.sourceEpoch === sourceEpoch &&
    Number.isSafeInteger(metadata.baseRevision) &&
    (metadata.baseRevision as number) >= 0 &&
    Number.isSafeInteger(metadata.targetRevision) &&
    metadata.targetRevision === revision &&
    metadata.targetRevision === (metadata.baseRevision as number) + 1 &&
    Number.isSafeInteger(metadata.capturedAt) &&
    (metadata.capturedAt as number) >= 0
  )
}

export interface CloudRestoreOptions<T> {
  /** A translated filename label, such as the existing pre-import snapshot label. */
  snapshotName: string
  /** Read a fresh, complete local payload immediately before applying cloud data. */
  exportLocalData: () => Promise<BackupPayload>
  /** Must resolve only after the platform has accepted the generated ZIP. */
  saveSnapshot: (file: BackupZipFile) => Promise<SaveOutcome>
  /** Browser downloads and iOS shares need explicit user confirmation that a copy was saved. */
  confirmExternalSnapshot?: (outcome: ExternalSnapshotOutcome, filename: string) => Promise<boolean>
  /** This callback may write to the local database and runs only after both validations. */
  applyCloudData: (incoming: ValidatedCloudBackup) => Promise<T>
}

/** Run the shared local snapshot gate after a complete cloud archive has been validated. */
export async function restorePreparedCloudBackupSafely<T>(
  incoming: ValidatedCloudBackup,
  sourceState: { sourceEpoch: number; revision: number },
  options: CloudRestoreOptions<T>,
) {
  if (incoming.skipped > 0) throw new CloudRestoreGuardError('invalid_cloud_data')

  const localPayload = await options.exportLocalData()
  const snapshot = buildBackupZip(localPayload, options.snapshotName, ALL_SECTIONS)
  const outcome = await options.saveSnapshot(snapshot)
  if (outcome.kind === 'canceled') throw new CloudRestoreGuardError('local_snapshot_canceled')
  if (
    outcome.kind !== 'saved' &&
    !(await options.confirmExternalSnapshot?.(outcome, snapshot.filename))
  ) {
    throw new CloudRestoreGuardError('local_snapshot_unconfirmed')
  }

  const result = await options.applyCloudData(incoming)
  return {
    snapshotFilename: snapshot.filename,
    snapshotOutcome: outcome,
    sourceEpoch: sourceState.sourceEpoch,
    revision: sourceState.revision,
    result,
  }
}

/**
 * Verify a downloaded cloud ZIP, save a full-account local ZIP, then allow any
 * cloud restore callback to mutate local data. A failure at either gate never applies.
 */
export async function restoreCloudSnapshotSafely<T>(
  downloader: CloudSnapshotDownloader,
  snapshotId: string,
  options: CloudRestoreOptions<T>,
) {
  const downloaded = await downloader.downloadSnapshot(snapshotId)
  const archive = await readBackupZipStream(downloaded.body, downloaded.byteLength)
  if (!archive.ok) throw new CloudRestoreGuardError('invalid_cloud_archive')
  // Older cloud ZIPs have no embedded source marker. New ZIPs must agree with
  // the server manifest before any local snapshot or data write begins.
  if (
    archive.archiveMetadata !== undefined &&
    !cloudSnapshotMatchesServer(archive.archiveMetadata, downloaded.sourceEpoch, downloaded.revision)
  ) {
    throw new CloudRestoreGuardError('invalid_cloud_archive')
  }
  const incoming: ValidatedCloudBackup = { ...archive, ok: true }
  return restorePreparedCloudBackupSafely(incoming, downloaded, options)
}
