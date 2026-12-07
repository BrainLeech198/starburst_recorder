import { describe, expect, it } from 'vitest'
import { createCloudSnapshotCheckpointStore } from './cloudSnapshotCheckpoint'
import type { CloudSyncStateStore } from './cloudSnapshotCheckpoint'
import type { CloudSnapshotUploadCheckpoint } from './cloudSnapshotUpload'

class MemoryState implements CloudSyncStateStore {
  value: string | null = null
  async getCloudSyncState() { return this.value }
  async setCloudSyncState(_key: string, value: string) { this.value = value }
  async deleteCloudSyncState() { this.value = null }
}

const checkpoint: CloudSnapshotUploadCheckpoint = {
  owner: { accountId: 'account-1', deviceId: 'device-1' },
  archiveTime: 1_796_551_200_000,
  archiveMetadataVersion: 1,
  request: { slot: 'instant', sourceEpoch: 1, baseRevision: 0, byteLength: 3, partSha256: ['a'.repeat(64)] },
  session: {
    uploadId: 'upload-1',
    slot: 'instant',
    byteLength: 3,
    partSize: 8 * 1024 * 1024,
    partCount: 1,
    manifestSha256: 'b'.repeat(64),
    expiresAt: 1_796_551_500_000,
  },
}

describe('cloud snapshot checkpoint store', () => {
  it('round-trips only upload metadata through the local database state adapter', async () => {
    const state = new MemoryState()
    const store = createCloudSnapshotCheckpointStore(state)
    await store.save(checkpoint)

    expect(await store.load()).toEqual(checkpoint)
    expect(state.value).not.toContain('accessToken')
    await store.clear()
    expect(await store.load()).toBeNull()
  })

  it('ignores malformed and unsupported checkpoint records', async () => {
    const state = new MemoryState()
    const store = createCloudSnapshotCheckpointStore(state)
    state.value = '{broken'
    expect(await store.load()).toBeNull()
    state.value = JSON.stringify({ version: 2, checkpoint })
    expect(await store.load()).toBeNull()
  })

  it('accepts legacy checkpoints without a ZIP marker so their original bytes can resume', async () => {
    const state = new MemoryState()
    const store = createCloudSnapshotCheckpointStore(state)
    const legacyCheckpoint = { ...checkpoint }
    delete legacyCheckpoint.archiveMetadataVersion
    state.value = JSON.stringify({ version: 1, checkpoint: legacyCheckpoint })

    expect(await store.load()).toEqual(legacyCheckpoint)
  })

  it('keeps incremental checkpoint identity without persisting any record content', async () => {
    const state = new MemoryState()
    const store = createCloudSnapshotCheckpointStore(state, 'active-change-upload-v1')
    const changeCheckpoint: CloudSnapshotUploadCheckpoint = {
      ...checkpoint,
      request: { ...checkpoint.request, archiveKind: 'changes' },
      session: { ...checkpoint.session, archiveKind: 'changes' },
      changeIds: ['change-id-1'],
    }
    await store.save(changeCheckpoint)
    expect(await store.load()).toEqual(changeCheckpoint)
    expect(state.value).toContain('change-id-1')
    expect(state.value).not.toContain('record')
  })
})
