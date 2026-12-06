import { describe, expect, it } from 'vitest'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import type { CloudSyncCursor, CloudSyncPushClient, CloudSyncPushCheckpointStore, CloudSyncPushStateStore } from './cloudSyncPush'
import { pushCloudSyncPendingChanges } from './cloudSyncPush'
import type { CloudSnapshotUploadCheckpoint } from './cloudSnapshotUpload'

const owner = { accountId: 'account-a', deviceId: 'device-a' }
const testTime = Date.UTC(2026, 11, 6, 12)

function change(changeId = 'change-1'): CloudSyncPendingChange {
  return {
    source: 'database', key: 'diaryEntry:entry-1', entityType: 'diaryEntry', entityId: 'entry-1',
    changeId, changedAt: 100, operation: 'upsert',
    record: { id: 'entry-1', content: 'local text', images: [] },
  }
}

class MemoryState implements CloudSyncPushStateStore {
  values = new Map<string, string>()
  async getCloudSyncState(key: string) { return this.values.get(key) ?? null }
  async setCloudSyncState(key: string, value: string) { this.values.set(key, value) }
}

class MemoryCheckpoints implements CloudSyncPushCheckpointStore {
  value: CloudSnapshotUploadCheckpoint | null = null
  async load() { return this.value }
  async save(value: CloudSnapshotUploadCheckpoint) { this.value = value }
  async clear() { this.value = null }
}

function setup({ revision = 4, pending = [change()], ack = true } = {}) {
  const state = new MemoryState()
  const checkpoints = new MemoryCheckpoints()
  const calls: string[] = []
  let acknowledged = 0
  let requestBaseRevision = 0
  const client: CloudSyncPushClient = {
    async getDevices() {
      calls.push('devices')
      return { primaryDeviceId: owner.deviceId, sourceEpoch: 2, revision, devices: [] }
    },
    async createUpload(request) {
      calls.push(`create:${request.archiveKind}`)
      requestBaseRevision = request.baseRevision
      return {
        uploadId: 'upload-change-1', archiveKind: 'changes', slot: request.slot,
        byteLength: request.byteLength, partSize: 8 * 1024 * 1024,
        partCount: request.partSha256.length, manifestSha256: 'a'.repeat(64), expiresAt: 500,
      }
    },
    async uploadPart() {
      expect(checkpoints.value).not.toBeNull()
      calls.push('part')
    },
    async getUpload(uploadId) {
      calls.push(`status:${uploadId}`)
      return {
        uploadId, archiveKind: 'changes', slot: 'instant', status: 'uploading',
        byteLength: 1, partSize: 8 * 1024 * 1024, partCount: 1, expiresAt: 500,
      }
    },
    async completeUpload(uploadId) {
      calls.push(`complete:${uploadId}`)
      return {
        snapshotId: uploadId, archiveKind: 'changes', slot: 'instant', byteLength: 1,
        manifestSha256: 'a'.repeat(64), revision: requestBaseRevision + 1,
        etag: 'object-etag', completedAt: 200,
      }
    },
    async cancelUpload(uploadId) { calls.push(`cancel:${uploadId}`) },
  }
  const dependencies = {
    client,
    owner,
    state,
    checkpoints,
    pendingChanges: async () => pending,
    acknowledgeChange: async () => { acknowledged += 1; return ack },
    now: () => testTime,
  }
  return { dependencies, state, checkpoints, calls, get acknowledged() { return acknowledged } }
}

async function saveBaseline(state: MemoryState, cursor: CloudSyncCursor) {
  const key = `cloud-sync-cursor-v1:${encodeURIComponent(cursor.accountId)}:${encodeURIComponent(cursor.deviceId)}`
  await state.setCloudSyncState(key, JSON.stringify(cursor))
}

describe('primary cloud sync push coordinator', () => {
  it('requires a full recovery baseline before sending incremental records', async () => {
    const test = setup()
    expect(await pushCloudSyncPendingChanges(test.dependencies)).toEqual({ status: 'baseline-required' })
    expect(test.calls).toEqual(['devices'])
    expect(test.checkpoints.value).toBeNull()
  })

  it('uploads a bounded outbox batch, confirms only after completion, and advances its cursor', async () => {
    const test = setup()
    await saveBaseline(test.state, {
      ...owner, sourceEpoch: 2, revision: 4, lastSyncedAt: 10,
    })

    const result = await pushCloudSyncPendingChanges(test.dependencies)
    expect(result).toEqual({ status: 'uploaded', revision: 5, acknowledged: 1, morePending: false })
    expect(test.calls).toEqual(['devices', 'create:changes', 'part', 'complete:upload-change-1'])
    expect(test.acknowledged).toBe(1)
    expect(test.checkpoints.value).toBeNull()
    const cursor = JSON.parse(test.state.values.get(
      `cloud-sync-cursor-v1:${encodeURIComponent(owner.accountId)}:${encodeURIComponent(owner.deviceId)}`) ?? '{}')
    expect(cursor).toMatchObject({ ...owner, sourceEpoch: 2, revision: 5, lastSyncedAt: testTime })
  })

  it('leaves the current outbox marker when an edit changed during upload', async () => {
    const test = setup({ ack: false })
    await saveBaseline(test.state, { ...owner, sourceEpoch: 2, revision: 4, lastSyncedAt: 10 })
    const result = await pushCloudSyncPendingChanges(test.dependencies)
    expect(result).toMatchObject({ status: 'uploaded', revision: 5, acknowledged: 0, morePending: true })
    expect(test.acknowledged).toBe(1)
  })

  it('reports a changed remote head as a branch and performs no upload', async () => {
    const test = setup({ revision: 6 })
    await saveBaseline(test.state, { ...owner, sourceEpoch: 2, revision: 4, lastSyncedAt: 10 })
    const result = await pushCloudSyncPendingChanges(test.dependencies)
    expect(result).toMatchObject({ status: 'branch-required', cursor: { revision: 4 }, remote: { revision: 6 } })
    expect(test.calls).toEqual(['devices'])
  })
})
