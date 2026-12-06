import { describe, expect, it, vi } from 'vitest'
import { emptyPayload } from '@/features/diary/diaryBackup'
import { buildBackupZip } from '@/features/diary/diaryBackupArchive'
import { createCloudSyncChangeArchive } from './cloudSyncChangeArchive'
import type { CloudSyncReplicaDependencies } from './cloudSyncReplica'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import { CloudSyncReplicaPartialError, syncCloudReplicaOnce } from './cloudSyncReplica'
import type { CloudSyncPullClient } from './cloudSyncPull'
import type { CloudSyncPushStateStore } from './cloudSyncPush'

const owner = { accountId: 'account-a', deviceId: 'device-b' }
const cursorKey = `cloud-sync-cursor-v1:${encodeURIComponent(owner.accountId)}:${encodeURIComponent(owner.deviceId)}`

function change(changeId: string, content = 'remote'): CloudSyncPendingChange {
  return {
    source: 'database', key: 'diaryEntry:entry-1', entityType: 'diaryEntry', entityId: 'entry-1',
    changeId, changedAt: 10, operation: 'upsert',
    record: {
      id: 'entry-1', code: 'abc1234', dateKey: '2026-12-06', content,
      images: [], tags: [], createdAt: 1, updatedAt: 2, deletedAt: null,
    },
  }
}

function setup({ primaryDeviceId = 'device-a', pending = [] as CloudSyncPendingChange[] } = {}) {
  const values = new Map<string, string>([[cursorKey, JSON.stringify({ ...owner, sourceEpoch: 2, revision: 0, lastSyncedAt: 1 })]])
  const state: CloudSyncPushStateStore = {
    async getCloudSyncState(key) { return values.get(key) ?? null },
    async setCloudSyncState(key, value) { values.set(key, value) },
  }
  const archive = createCloudSyncChangeArchive([change('remote-1')], 2, 0, new Date('2026-12-06T00:00:00.000Z'))
  const chunks = [...archive.chunks]
  const bytes = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.byteLength, 0))
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  const events: string[] = []
  const client: CloudSyncPullClient = {
    async getDevices() {
      events.push('devices')
      return { primaryDeviceId, sourceEpoch: 2, revision: 1, devices: [] }
    },
    async listChangeBatches(afterRevision) {
      events.push(`list:${afterRevision}`)
      return {
        sourceEpoch: 2, revision: 1, afterRevision, nextRevision: 1, hasMore: false,
        batches: [{ revision: 1, uploadId: 'batch-1', sourceEpoch: 2, baseRevision: 0, createdAt: 2 }],
      }
    },
    async downloadChangeBatch(uploadId) {
      events.push(`download:${uploadId}`)
      return {
        snapshotId: uploadId, byteLength: bytes.byteLength,
        manifestSha256: 'a'.repeat(64), etag: 'etag', sourceEpoch: 2, revision: 1,
        body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close() } }),
      }
    },
  }
  const dependencies: CloudSyncReplicaDependencies = {
    client,
    owner,
    state,
    pendingChanges: async () => pending,
    snapshotName: '同步前快照',
    async exportLocalData() { events.push('read-local-data'); return emptyPayload() },
    async saveSnapshot() { events.push('snapshot-save'); return { kind: 'saved' as const } },
    async applyDatabase() { events.push('database') },
    async applyLocalStorage() { events.push('localStorage') },
    now: () => 50,
  }
  return { dependencies, values, events }
}

describe('replica cloud sync coordinator', () => {
  it('stops for a missing baseline or when this device is already primary', async () => {
    const missing = setup()
    missing.values.delete(cursorKey)
    expect(await syncCloudReplicaOnce(missing.dependencies)).toEqual({ status: 'baseline-required' })

    const primary = setup({ primaryDeviceId: owner.deviceId })
    expect(await syncCloudReplicaOnce(primary.dependencies)).toEqual({ status: 'primary-device' })
  })

  it('merges the first cloud snapshot with local data and saves its exact cursor', async () => {
    const test = setup()
    test.values.delete(cursorKey)
    const payload = emptyPayload()
    payload.entries.push({
      id: 'entry-cloud', code: 'abc1234', dateKey: '2026-12-06', content: 'Cloud entry',
      images: [], tags: [], createdAt: 1, updatedAt: 2, deletedAt: null,
    })
    const zip = buildBackupZip(payload)
    const chunks = [...zip.chunks]
    const bytes = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.byteLength, 0))
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
    test.dependencies.client.listSnapshots = async () => [{
      snapshotId: 'snapshot-1', sourceEpoch: 2, revision: 0, completedAt: 10,
    }]
    test.dependencies.client.downloadSnapshot = async () => ({
      snapshotId: 'snapshot-1', byteLength: bytes.byteLength, manifestSha256: 'a'.repeat(64),
      etag: 'snapshot-etag', sourceEpoch: 2, revision: 0,
      body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close() } }),
    })
    const appliedSections: unknown[] = []
    test.dependencies.applyDatabase = async (sections) => { appliedSections.push(sections) }

    const result = await syncCloudReplicaOnce(test.dependencies)

    expect(result).toMatchObject({ status: 'applied', nextRevision: 0, remoteRevision: 1, hasMore: true })
    expect(appliedSections[0]).toMatchObject({ databaseSections: { diary: { entries: [{ id: 'entry-cloud' }] } } })
    expect(test.events).toContain('snapshot-save')
    expect(JSON.parse(test.values.get(cursorKey) ?? '{}')).toMatchObject({ sourceEpoch: 2, revision: 0 })
  })

  it('pauses when the local queue reaches the complete conflict scan limit', async () => {
    const test = setup({ pending: Array.from({ length: 1000 }, (_, index) => change(`local-${index}`)) })
    expect(await syncCloudReplicaOnce(test.dependencies)).toEqual({ status: 'pending-limit', limit: 1000 })
    expect(test.events).toEqual(['devices'])
  })

  it('shows local and remote branches without creating a snapshot or applying until a choice is made', async () => {
    const local = change('local-1', 'local text')
    const test = setup({ pending: [local] })
    const result = await syncCloudReplicaOnce(test.dependencies)

    expect(result).toMatchObject({ status: 'conflicts-required', conflicts: [{ key: local.key }], nextRevision: 1 })
    expect(test.events).toEqual(['devices', 'devices', 'list:0', 'download:batch-1'])
    expect(test.values.get(cursorKey)).toContain('"revision":0')
  })

  it('saves the local ZIP before apply and advances only to the downloaded revision', async () => {
    const local = change('local-1', 'local text')
    const test = setup({ pending: [local] })
    const result = await syncCloudReplicaOnce(test.dependencies, { [local.key]: 'remote' })

    expect(result).toMatchObject({ status: 'applied', nextRevision: 1, remoteRevision: 1, conflictCount: 1 })
    expect(test.events.slice(-5)).toEqual(['read-local-data', 'read-local-data', 'snapshot-save', 'database', 'localStorage'])
    expect(JSON.parse(test.values.get(cursorKey) ?? '{}')).toMatchObject({ sourceEpoch: 2, revision: 1, lastSyncedAt: 50 })
  })

  it('requires a fresh choice when either conflict branch changed after it was displayed', async () => {
    const local = change('local-new', 'edited after the conflict was shown')
    const test = setup({ pending: [local] })
    const result = await syncCloudReplicaOnce(test.dependencies, { [local.key]: 'remote' }, {
      [local.key]: { localChangeId: 'local-old', remoteChangeId: 'remote-1' },
    })
    expect(result).toMatchObject({ status: 'conflicts-required', conflicts: [{ local: { changeId: 'local-new' } }] })
    expect(test.events).not.toContain('snapshot-save')
    expect(test.values.get(cursorKey)).toContain('"revision":0')
  })

  it('does not apply or advance the cursor if a conflicting local edit changes during save confirmation', async () => {
    const test = setup()
    let reads = 0
    test.dependencies.pendingChanges = async () => {
      reads += 1
      return reads === 1 ? [] : [change('local-created-during-save')]
    }
    const applyDatabase = vi.fn()
    test.dependencies.applyDatabase = applyDatabase
    test.dependencies.confirmExternalSnapshot = async () => true
    test.dependencies.saveSnapshot = async () => ({ kind: 'downloaded' })

    await expect(syncCloudReplicaOnce(test.dependencies)).rejects.toMatchObject({ code: 'local_state_changed' })
    expect(applyDatabase).not.toHaveBeenCalled()
    expect(test.values.get(cursorKey)).toContain('"revision":0')
  })

  it('reports an applied snapshot when saving the post-apply cursor fails', async () => {
    const test = setup()
    test.dependencies.state.setCloudSyncState = async () => { throw new Error('disk unavailable') }

    await expect(syncCloudReplicaOnce(test.dependencies)).rejects.toMatchObject<Partial<CloudSyncReplicaPartialError>>({
      stage: 'cursor', snapshotFilename: expect.stringContaining('.zip'),
    })
    expect(test.events.slice(-3)).toEqual(['snapshot-save', 'database', 'localStorage'])
  })
})
