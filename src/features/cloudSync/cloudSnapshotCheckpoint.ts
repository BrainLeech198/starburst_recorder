import type { RecoverySlot } from './cloudSyncClient'
import { CLOUD_SYNC_PART_SIZE_BYTES } from './cloudSyncClient'
import type { CloudSnapshotUploadCheckpoint } from './cloudSnapshotUpload'

const STATE_KEY = 'active-snapshot-upload-v1'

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
      typeof owner.accountId !== 'string' || owner.accountId.trim() === '' ||
      typeof owner.deviceId !== 'string' || owner.deviceId.trim() === '' ||
      !Number.isSafeInteger(request.byteLength) || Number(request.byteLength) <= 0 ||
      !Array.isArray(request.partSha256) ||
      request.partSha256.length !== Math.ceil(Number(request.byteLength) / CLOUD_SYNC_PART_SIZE_BYTES) ||
      !request.partSha256.every((hash) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)) ||
      typeof session.uploadId !== 'string' || session.uploadId.length === 0 ||
      session.slot !== request.slot || session.byteLength !== request.byteLength ||
      !Number.isSafeInteger(session.partCount) || session.partCount !== request.partSha256.length ||
      session.partSize !== CLOUD_SYNC_PART_SIZE_BYTES ||
      typeof session.manifestSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(session.manifestSha256) ||
      !Number.isSafeInteger(session.expiresAt) || Number(session.expiresAt) <= 0
    ) return null
    if (checkpoint.archiveTime !== undefined && !Number.isSafeInteger(checkpoint.archiveTime)) return null
    return checkpoint as unknown as CloudSnapshotUploadCheckpoint
  } catch {
    return null
  }
}

/** Persist only resumable protocol metadata; no bearer token or user record content is stored here. */
export function createCloudSnapshotCheckpointStore(state: CloudSyncStateStore) {
  return {
    load: async () => parseCheckpoint(await state.getCloudSyncState(STATE_KEY)),
    save: async (checkpoint: CloudSnapshotUploadCheckpoint) => {
      await state.setCloudSyncState(STATE_KEY, JSON.stringify({ version: 1, checkpoint }))
    },
    clear: () => state.deleteCloudSyncState(STATE_KEY),
  }
}
