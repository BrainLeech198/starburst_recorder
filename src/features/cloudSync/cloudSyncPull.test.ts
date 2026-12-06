import { describe, expect, it, vi } from 'vitest'
import type { CloudChangeBatchIndex, CloudDeviceState } from './cloudSyncClient'
import { createCloudSyncChangeArchive } from './cloudSyncChangeArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import { downloadCloudSyncChanges } from './cloudSyncPull'
import type { CloudSyncPullClient } from './cloudSyncPull'

const remoteState: CloudDeviceState = { primaryDeviceId: 'phone', sourceEpoch: 2, revision: 2, devices: [] }
const archiveTime = new Date(Date.UTC(2026, 0, 1))

function pending(key: string, changeId: string): CloudSyncPendingChange {
  return {
    source: 'database', key, entityType: 'diaryEntry', entityId: key.slice(key.indexOf(':') + 1),
    changeId, changedAt: 10, operation: 'upsert', record: { id: 'entry', content: 'value', images: [] },
  }
}

function makeClient(changes: CloudSyncPendingChange[][], overrides: Partial<CloudSyncPullClient> = {}) {
  const indexes: CloudChangeBatchIndex[] = changes.map((_, i) => ({
    revision: i + 1, uploadId: `batch-${i + 1}`, sourceEpoch: 2, baseRevision: i, createdAt: i + 1,
  }))
  const archives = new Map(indexes.map((index, i) => [
    index.uploadId,
    createCloudSyncChangeArchive(changes[i], 2, index.baseRevision, archiveTime),
  ]))
  const calls: string[] = []
  const client = {
    async getDevices() { calls.push('devices'); return remoteState },
    async listChangeBatches(afterRevision: number) {
      calls.push(`list:${afterRevision}`)
      const batches = indexes.filter((item) => item.revision > afterRevision)
      return {
        sourceEpoch: 2, revision: remoteState.revision, afterRevision,
        nextRevision: batches.at(-1)?.revision ?? afterRevision,
        hasMore: false, batches,
      }
    },
    async downloadChangeBatch(uploadId: string) {
      calls.push(`download:${uploadId}`)
      const file = archives.get(uploadId)!
      const revision = Number(uploadId.slice('batch-'.length))
      const chunks = [...file.chunks]
      const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0))
      let offset = 0
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
      return {
        snapshotId: uploadId, byteLength: bytes.byteLength, manifestSha256: 'a'.repeat(64), etag: 'etag', sourceEpoch: 2, revision,
        body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close() } }),
      }
    },
    ...overrides,
  } as unknown as CloudSyncPullClient
  return { client, calls, indexes }
}

describe('cloud sync incremental pull', () => {
  it('downloads and validates contiguous archives and reports same-record local branches', async () => {
    const remote = pending('diaryEntry:entry-1', 'remote-1')
    const test = makeClient([[remote], [pending('diaryEntry:entry-2', 'remote-2')]])
    const result = await downloadCloudSyncChanges(
      test.client,
      { sourceEpoch: 2, revision: 0 },
      [pending('diaryEntry:entry-1', 'local-1')],
    )

    expect(result).toMatchObject({ status: 'downloaded', nextRevision: 2, hasMore: false })
    if (result.status !== 'downloaded') throw new Error('expected downloaded result')
    expect(result.batches.map((batch) => batch.archive.changes[0].changeId)).toEqual(['remote-1', 'remote-2'])
    expect(result.conflicts.map((conflict) => conflict.key)).toEqual(['diaryEntry:entry-1'])
    expect(test.calls).toEqual(['devices', 'list:0', 'download:batch-1', 'download:batch-2'])
  })

  it('stops for a new source epoch without downloading any batches', async () => {
    const getDevices = vi.fn(async () => ({ ...remoteState, sourceEpoch: 3 }))
    const test = makeClient([[pending('diaryEntry:entry-1', 'remote-1')]], { getDevices })
    const result = await downloadCloudSyncChanges(test.client, { sourceEpoch: 2, revision: 0 }, [])
    expect(result).toMatchObject({ status: 'branch-required', reason: 'source-epoch' })
    expect(getDevices).toHaveBeenCalledOnce()
    expect(test.calls).toEqual([])
  })

  it('limits work to the requested batch count and returns the next cursor', async () => {
    const test = makeClient([
      [pending('diaryEntry:entry-1', 'remote-1')],
      [pending('diaryEntry:entry-2', 'remote-2')],
    ])
    const result = await downloadCloudSyncChanges(test.client, { sourceEpoch: 2, revision: 0 }, [], 1)
    expect(result).toMatchObject({ status: 'downloaded', nextRevision: 1, hasMore: true })
    expect(test.calls).toEqual(['devices', 'list:0', 'download:batch-1'])
  })

  it('rejects a ZIP whose protected change envelope does not match the batch index', async () => {
    const valid = makeClient([[pending('diaryEntry:entry-1', 'remote-1')]])
    const wrongArchive = createCloudSyncChangeArchive([pending('diaryEntry:entry-1', 'remote-1')], 2, 1, archiveTime)
    const wrongChunks = [...wrongArchive.chunks]
    const fileBytes = new Uint8Array(wrongChunks.reduce((total, chunk) => total + chunk.byteLength, 0))
    let offset = 0
    for (const chunk of wrongChunks) { fileBytes.set(chunk, offset); offset += chunk.byteLength }
    const client = {
      ...valid.client,
      async downloadChangeBatch(uploadId: string) {
        return {
          snapshotId: uploadId, byteLength: fileBytes.byteLength, manifestSha256: 'a'.repeat(64), etag: 'etag', sourceEpoch: 2, revision: 1,
          body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(fileBytes); controller.close() } }),
        }
      },
    } as CloudSyncPullClient
    await expect(downloadCloudSyncChanges(client, { sourceEpoch: 2, revision: 0 }, []))
      .rejects.toThrow('does not match its index')
  })
})
