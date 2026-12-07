import type { RecoverySlot } from './cloudSyncClient'
import { CLOUD_SYNC_PART_SIZE_BYTES } from './cloudSyncClient'
import type { CloudSnapshotUploadCheckpoint } from './cloudSnapshotUpload'

const DEFAULT_STATE_KEY = 'active-snapshot-upload-v1'

export interface CloudSyncStateStore {
  getCloudSyncState(key: string): Promise<string | null>
  setCloudSyncState(key: string, value: string): Promise<void>
  deleteCloudSyncState(key: string): Promise<void>
}

const SLOTS: RecoverySlot[] = [
  'instant',
  'manual',
  'scheduled-today-00',
  'scheduled-today-12',
  'scheduled-yesterday-12',
  'scheduled-two-days-12',
  'scheduled-three-days-12',
]

function parseCheckpoint(raw: string | null): CloudSnapshotUploadCheckpoint | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (parsed.version !== 1 || !parsed.checkpoint || typeof parsed.checkpoint !== 'object') return null
    const checkpoint = parsed.checkpoint as Record<string, unknown>
    if (!checkpoint.owner || typeof checkpoint.owner !== 'object') return null
    const owner = checkpoint.owner as Record<string, unknown>
    if (!checkpoint.request || typeof checkpoint.request !== 'object' || !checkpoint.session || typeof checkpoint.session !== 'object') return null
    const request = checkpoint.request as Record<string, unknown>
    const session = checkpoint.session as Record<string, unknown>
    if (
      !SLOTS.includes(request.slot as RecoverySlot) ||
      (request.archiveKind !== undefined && !['snapshot', 'changes'].includes(request.archiveKind as string)) ||
      typeof owner.accountId !== 'string' || owner.accountId.trim() === '' ||
      typeof owner.deviceId !== 'string' || owner.deviceId.trim() === '' ||
      !Number.isSafeInteger(request.byteLength) || Number(request.byteLength) <= 0 ||
      !Number.isSafeInteger(request.sourceEpoch) || Number(request.sourceEpoch) < 1 ||
      !Number.isSafeInteger(request.baseRevision) || Number(request.baseRevision) < 0 ||
      !Array.isArray(request.partSha256) ||
      request.partSha256.length !== Math.ceil(Number(request.byteLength) / CLOUD_SYNC_PART_SIZE_BYTES) ||
      !request.partSha256.every((hash) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)) ||
      typeof session.uploadId !== 'string' || session.uploadId.length === 0 ||
      session.slot !== request.slot || session.byteLength !== request.byteLength ||
      (session.archiveKind !== undefined && session.archiveKind !== (request.archiveKind ?? 'snapshot')) ||
      !Number.isSafeInteger(session.partCount) || session.partCount !== request.partSha256.length ||
      session.partSize !== CLOUD_SYNC_PART_SIZE_BYTES ||
      typeof session.manifestSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(session.manifestSha256) ||
      !Number.isSafeInteger(session.expiresAt) || Number(session.expiresAt) <= 0
    ) return null
    if (checkpoint.archiveTime !== undefined && (!Number.isSafeInteger(checkpoint.archiveTime) || Number(checkpoint.archiveTime) < 0)) return null
    if (checkpoint.archiveMetadataVersion !== undefined && checkpoint.archiveMetadataVersion !== 1) return null
    if (checkpoint.archiveMetadataVersion === 1 && checkpoint.archiveTime === undefined) return null
    if (
      checkpoint.changeIds !== undefined &&
      (!Array.isArray(checkpoint.changeIds) ||
        checkpoint.changeIds.length < 1 ||
        checkpoint.changeIds.length > 1000 ||
        !checkpoint.changeIds.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 128) ||
        new Set(checkpoint.changeIds).size !== checkpoint.changeIds.length ||
        request.archiveKind !== 'changes')
    ) return null
    return checkpoint as unknown as CloudSnapshotUploadCheckpoint
  } catch {
    return null
  }
}

/** Persist only resumable protocol metadata; no bearer token or user record content is stored here. */
export function createCloudSnapshotCheckpointStore(state: CloudSyncStateStore, stateKey = DEFAULT_STATE_KEY) {
  return {
    load: async () => parseCheckpoint(await state.getCloudSyncState(stateKey)),
    save: async (checkpoint: CloudSnapshotUploadCheckpoint) => {
      await state.setCloudSyncState(stateKey, JSON.stringify({ version: 1, checkpoint }))
    },
    clear: () => state.deleteCloudSyncState(stateKey),
  }
}
