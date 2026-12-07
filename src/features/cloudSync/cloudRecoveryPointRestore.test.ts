import { describe, expect, it, vi } from 'vitest'
import { ALL_SECTIONS, emptyPayload } from '@/features/diary/diaryBackup'
import { buildBackupZip, readBackupZipStream } from '@/features/diary/diaryBackupArchive'
import type { BackupZipFile } from '@/features/diary/diaryBackupArchive'
import { createCloudSyncChangeArchive } from './cloudSyncChangeArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import type { CloudRecoveryPointBatchPage, CloudRecoveryPointManifest, VerifiedSnapshotDownload } from './cloudSyncClient'
import { createCloudRecoveryPointBackupZip, restoreCloudRecoveryPointSafely } from './cloudRecoveryPointRestore'

const baselineCapturedAt = Date.parse('2026-12-07T04:00:00.000Z')
const revisionFiveCapturedAt = Date.parse('2026-12-07T04:01:00.000Z')
const revisionSixCapturedAt = Date.parse('2026-12-07T04:02:00.000Z')

function bytesOf(file: BackupZipFile) {
  const chunks = [...file.chunks]
  const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0))
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

function downloadOf(snapshotId: string, revision: number, bytes: Uint8Array): VerifiedSnapshotDownload {
  let offset = 0
  return {
    snapshotId,
    byteLength: bytes.byteLength,
    manifestSha256: 'a'.repeat(64),
    etag: `etag-${snapshotId}`,
    sourceEpoch: 2,
    revision,
    body: new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= bytes.byteLength) return controller.close()
        const end = Math.min(offset + 19, bytes.byteLength)
        controller.enqueue(bytes.slice(offset, end))
        offset = end
      },
    }),
  }
}

function entry(content: string) {
  return {
    id: 'entry-1', code: 'a1b2c3d', dateKey: '2026-12-07', content,
    images: [], tags: [], createdAt: 1, updatedAt: 1, deletedAt: null,
  }
}

function baselineBytes() {
  const payload = emptyPayload()
  payload.entries = [entry('baseline')]
  const archive = buildBackupZip(payload, '基线', ALL_SECTIONS, new Date(baselineCapturedAt), {
    format: 'starburst-cloud-sync-snapshot', version: 1, capturedAt: baselineCapturedAt,
    sourceEpoch: 2, baseRevision: 3, targetRevision: 4,
  })
  return bytesOf(archive)
}

function change(revision: number, content: string): CloudSyncPendingChange {
  const record = entry(content)
  return {
    source: 'database', key: 'diaryEntry:entry-1', entityType: 'diaryEntry', entityId: 'entry-1',
    changeId: `change-${revision}`, changedAt: revision, operation: 'upsert', record,
  }
}

function pointManifest(): CloudRecoveryPointManifest {
  return {
    recoveryPointId: '00000000-0000-4000-8000-000000000010',
    kind: 'instant', sourceEpoch: 2, baseRevision: 4, revision: 6, capturedAt: 120,
    baseline: {
      snapshotId: '00000000-0000-4000-8000-000000000011', sourceEpoch: 2, revision: 4,
      byteLength: baselineBytes().byteLength, manifestSha256: 'a'.repeat(64), completedAt: 110,
    },
  }
}

function indexPage(afterRevision = 4): CloudRecoveryPointBatchPage {
  return {
    recoveryPointId: pointManifest().recoveryPointId,
    sourceEpoch: 2, baseRevision: 4, revision: 6, afterRevision,
    nextRevision: 6, hasMore: false,
    batches: [
      { revision: 5, uploadId: '00000000-0000-4000-8000-000000000015', sourceEpoch: 2, baseRevision: 4, createdAt: 115 },
      { revision: 6, uploadId: '00000000-0000-4000-8000-000000000016', sourceEpoch: 2, baseRevision: 5, createdAt: 120 },
    ],
  }
}

function clientStub(options: { page?: CloudRecoveryPointBatchPage; wrongDeltaMarker?: boolean } = {}) {
  const manifest = pointManifest()
  const delta5 = bytesOf(createCloudSyncChangeArchive([change(5, 'revision five')], 2, 4, new Date(revisionFiveCapturedAt)))
  const delta6 = bytesOf(createCloudSyncChangeArchive([change(6, 'revision six')], 2, 5, new Date(revisionSixCapturedAt)))
  return {
    async getRecoveryPointManifest() { return manifest },
    async downloadSnapshot(snapshotId: string) {
      return downloadOf(snapshotId, 4, baselineBytes())
    },
    async listRecoveryPointBatches() { return options.page ?? indexPage() },
    async downloadChangeBatch(uploadId: string) {
      if (uploadId.endsWith('15')) return downloadOf(uploadId, 5, delta5)
      if (options.wrongDeltaMarker) {
        return downloadOf(uploadId, 6, bytesOf(createCloudSyncChangeArchive([change(6, 'revision six')], 2, 4, new Date(revisionSixCapturedAt))))
      }
      return downloadOf(uploadId, 6, delta6)
    },
  }
}

describe('logical cloud recovery point restore', () => {
  it('exports the verified logical revision as a portable full ZIP', async () => {
    const file = await createCloudRecoveryPointBackupZip(clientStub(), pointManifest().recoveryPointId)
    const bytes = bytesOf(file)
    const archive = await readBackupZipStream(new Blob([bytes]).stream(), bytes.byteLength)

    expect(file.mime).toBe('application/zip')
    expect(archive.ok).toBe(true)
    expect(archive.payload.entries[0].content).toBe('revision six')
    expect(archive.archiveMetadata).toMatchObject({
      format: 'starburst-cloud-sync-snapshot', sourceEpoch: 2,
      baseRevision: 5, targetRevision: 6, capturedAt: pointManifest().capturedAt,
    })
  })

  it('validates the full chain, applies the latest record state, and snapshots locally first', async () => {
    const events: string[] = []
    const client = clientStub()
    const result = await restoreCloudRecoveryPointSafely(client, pointManifest().recoveryPointId, {
      snapshotName: '恢复前快照',
      async exportLocalData() { events.push('export'); return emptyPayload() },
      async saveSnapshot() { events.push('save'); return { kind: 'saved' } },
      async applyCloudData(incoming) {
        events.push('apply')
        expect(incoming.payload.entries[0].content).toBe('revision six')
        return 'restored'
      },
    })

    expect(events).toEqual(['export', 'save', 'apply'])
    expect(result).toMatchObject({ sourceEpoch: 2, revision: 6, result: 'restored' })
  })

  it('rejects a revision gap before exporting or applying local data', async () => {
    const page = indexPage()
    page.batches[0] = { ...page.batches[0], revision: 6, baseRevision: 5 }
    page.batches = [page.batches[0]]
    page.nextRevision = 6
    const exportLocalData = vi.fn(async () => emptyPayload())
    const applyCloudData = vi.fn(async () => 'must-not-apply')

    await expect(restoreCloudRecoveryPointSafely(clientStub({ page }), pointManifest().recoveryPointId, {
      snapshotName: '恢复前快照', exportLocalData,
      async saveSnapshot() { return { kind: 'saved' } }, applyCloudData,
    })).rejects.toMatchObject({ code: 'invalid_cloud_archive' })

    expect(exportLocalData).not.toHaveBeenCalled()
    expect(applyCloudData).not.toHaveBeenCalled()
  })

  it('rejects a ZIP whose embedded base revision disagrees with the server index', async () => {
    const exportLocalData = vi.fn(async () => emptyPayload())
    const applyCloudData = vi.fn(async () => 'must-not-apply')

    await expect(restoreCloudRecoveryPointSafely(clientStub({ wrongDeltaMarker: true }), pointManifest().recoveryPointId, {
      snapshotName: '恢复前快照', exportLocalData,
      async saveSnapshot() { return { kind: 'saved' } }, applyCloudData,
    })).rejects.toMatchObject({ code: 'invalid_cloud_archive' })

    expect(exportLocalData).not.toHaveBeenCalled()
    expect(applyCloudData).not.toHaveBeenCalled()
  })
})
