import { describe, expect, it, vi } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { ALL_SECTIONS, emptyPayload } from '@/features/diary/diaryBackup'
import { buildBackupZip } from '@/features/diary/diaryBackupArchive'
import type { BackupZipFile } from '@/features/diary/diaryBackupArchive'
import { restoreCloudSnapshotSafely, CloudRestoreGuardError } from './cloudSyncRestore'
import type { VerifiedSnapshotDownload } from './cloudSyncClient'

function bytesOf(chunks: Uint8Array[]) {
  const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0))
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

function downloadOf(bytes: Uint8Array): VerifiedSnapshotDownload {
  let offset = 0
  return {
    snapshotId: 'cloud-snapshot',
    byteLength: bytes.byteLength,
    manifestSha256: 'a'.repeat(64),
    etag: 'test-etag',
    sourceEpoch: 3,
    revision: 12,
    body: new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= bytes.byteLength) {
          controller.close()
          return
        }
        const end = Math.min(offset + 17, bytes.byteLength)
        controller.enqueue(bytes.slice(offset, end))
        offset = end
      },
    }),
  }
}

function downloaderOf(bytes: Uint8Array, events?: string[]) {
  return {
    async downloadSnapshot(snapshotId: string) {
      events?.push(`download:${snapshotId}`)
      return downloadOf(bytes)
    },
  }
}

async function readZipDocument(file: BackupZipFile) {
  const bytes = bytesOf([...file.chunks])
  return JSON.parse(strFromU8(unzipSync(bytes)['backup.json'])) as { sections: Record<string, unknown> }
}

function cloudZipBytes(archiveMetadata?: Record<string, unknown>) {
  const payload = emptyPayload()
  payload.entries = [{
    id: 'remote-entry',
    code: 'a1b2c3d',
    dateKey: '2026-12-06',
    content: 'Synthetic cloud restore record.',
    images: [],
    tags: [],
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  }]
  return bytesOf([...buildBackupZip(payload, '云端测试', ALL_SECTIONS, new Date('2026-12-07T04:00:00.000Z'), archiveMetadata).chunks])
}

describe('cloud restore local snapshot gate', () => {
  it('validates the cloud ZIP, saves every local section, then invokes apply', async () => {
    const events: string[] = []
    let savedFile: BackupZipFile | null = null
    const result = await restoreCloudSnapshotSafely(downloaderOf(cloudZipBytes(), events), 'snapshot-1', {
      snapshotName: '同步前快照',
      async exportLocalData() {
        events.push('export-local')
        return emptyPayload()
      },
      async saveSnapshot(file) {
        events.push('save-snapshot')
        savedFile = file
        return { kind: 'saved' }
      },
      async applyCloudData(incoming) {
        events.push('apply-cloud')
        expect(incoming.ok).toBe(true)
        return 'applied'
      },
    })

    expect(events).toEqual(['download:snapshot-1', 'export-local', 'save-snapshot', 'apply-cloud'])
    expect(result.result).toBe('applied')
    expect(result).toMatchObject({ sourceEpoch: 3, revision: 12 })
    expect(result.snapshotOutcome.kind).toBe('saved')
    expect(savedFile).not.toBeNull()
    expect(Object.keys((await readZipDocument(savedFile!)).sections).sort()).toEqual([...ALL_SECTIONS].sort())
  })

  it('does not read local data or invoke apply when the remote ZIP fails CRC/manifest validation', async () => {
    const bytes = cloudZipBytes()
    const exportLocalData = vi.fn(async () => emptyPayload())
    const saveSnapshot = vi.fn(async () => ({ kind: 'saved' as const }))
    const applyCloudData = vi.fn(async () => 'should-not-run')

    await expect(restoreCloudSnapshotSafely(downloaderOf(bytes.slice(0, bytes.byteLength - 8)), 'snapshot-2', {
      snapshotName: '同步前快照',
      exportLocalData,
      saveSnapshot,
      applyCloudData,
    })).rejects.toMatchObject<Partial<CloudRestoreGuardError>>({ code: 'invalid_cloud_archive' })

    expect(exportLocalData).not.toHaveBeenCalled()
    expect(saveSnapshot).not.toHaveBeenCalled()
    expect(applyCloudData).not.toHaveBeenCalled()
  })

  it('checks embedded cloud source revision against the server manifest before local work', async () => {
    const metadata = {
      format: 'starburst-cloud-sync-snapshot',
      version: 1,
      capturedAt: Date.parse('2026-12-07T04:00:00.000Z'),
      sourceEpoch: 3,
      baseRevision: 11,
      targetRevision: 12,
    }
    const applyCloudData = vi.fn(async () => 'applied')
    const result = await restoreCloudSnapshotSafely(
      downloaderOf(cloudZipBytes(metadata)),
      'snapshot-versioned',
      {
        snapshotName: '同步前快照',
        async exportLocalData() { return emptyPayload() },
        async saveSnapshot() { return { kind: 'saved' } },
        applyCloudData,
      },
    )
    expect(result.result).toBe('applied')
    expect(applyCloudData).toHaveBeenCalledWith(expect.objectContaining({ archiveMetadata: metadata }))

    const exportLocalData = vi.fn(async () => emptyPayload())
    const applyMismatched = vi.fn(async () => 'should-not-run')
    await expect(restoreCloudSnapshotSafely(
      downloaderOf(cloudZipBytes({ ...metadata, targetRevision: 11 })),
      'snapshot-out-of-order',
      {
        snapshotName: '同步前快照',
        exportLocalData,
        async saveSnapshot() { return { kind: 'saved' } },
        applyCloudData: applyMismatched,
      },
    )).rejects.toMatchObject<Partial<CloudRestoreGuardError>>({ code: 'invalid_cloud_archive' })
    expect(exportLocalData).not.toHaveBeenCalled()
    expect(applyMismatched).not.toHaveBeenCalled()
  })

  it('does not apply cloud data when the user cancels the snapshot save', async () => {
    const applyCloudData = vi.fn(async () => 'should-not-run')

    await expect(restoreCloudSnapshotSafely(downloaderOf(cloudZipBytes()), 'snapshot-3', {
      snapshotName: '同步前快照',
      async exportLocalData() {
        return emptyPayload()
      },
      async saveSnapshot() {
        return { kind: 'canceled' }
      },
      applyCloudData,
    })).rejects.toMatchObject<Partial<CloudRestoreGuardError>>({ code: 'local_snapshot_canceled' })

    expect(applyCloudData).not.toHaveBeenCalled()
  })

  it('requires explicit confirmation when the platform only starts a download', async () => {
    const applyCloudData = vi.fn(async () => 'should-not-run')
    const confirmExternalSnapshot = vi.fn(async () => false)

    await expect(restoreCloudSnapshotSafely(downloaderOf(cloudZipBytes()), 'snapshot-6', {
      snapshotName: '同步前快照',
      async exportLocalData() {
        return emptyPayload()
      },
      async saveSnapshot() {
        return { kind: 'downloaded' }
      },
      confirmExternalSnapshot,
      applyCloudData,
    })).rejects.toMatchObject<Partial<CloudRestoreGuardError>>({ code: 'local_snapshot_unconfirmed' })

    expect(confirmExternalSnapshot).toHaveBeenCalledOnce()
    expect(applyCloudData).not.toHaveBeenCalled()
  })

  it('continues after the user confirms an external snapshot was saved', async () => {
    const events: string[] = []
    const result = await restoreCloudSnapshotSafely(downloaderOf(cloudZipBytes()), 'snapshot-7', {
      snapshotName: '同步前快照',
      async exportLocalData() {
        return emptyPayload()
      },
      async saveSnapshot() {
        events.push('download-started')
        return { kind: 'downloaded' }
      },
      async confirmExternalSnapshot(_outcome, filename) {
        events.push(`confirm:${filename.endsWith('.zip')}`)
        return true
      },
      async applyCloudData() {
        events.push('apply-cloud')
        return 'applied'
      },
    })

    expect(events).toEqual(['download-started', 'confirm:true', 'apply-cloud'])
    expect(result.snapshotOutcome.kind).toBe('downloaded')
    expect(result.result).toBe('applied')
  })

  it('does not apply cloud data when snapshot generation or saving fails', async () => {
    const saveSnapshot = vi.fn(async () => ({ kind: 'saved' as const }))
    const applyCloudData = vi.fn(async () => 'should-not-run')

    await expect(restoreCloudSnapshotSafely(downloaderOf(cloudZipBytes()), 'snapshot-4', {
      snapshotName: '同步前快照',
      async exportLocalData() {
        throw new Error('local export failed')
      },
      saveSnapshot,
      applyCloudData,
    })).rejects.toThrow('local export failed')
    expect(saveSnapshot).not.toHaveBeenCalled()
    expect(applyCloudData).not.toHaveBeenCalled()

    await expect(restoreCloudSnapshotSafely(downloaderOf(cloudZipBytes()), 'snapshot-5', {
      snapshotName: '同步前快照',
      async exportLocalData() {
        return emptyPayload()
      },
      async saveSnapshot() {
        throw new Error('local save failed')
      },
      applyCloudData,
    })).rejects.toThrow('local save failed')
    expect(applyCloudData).not.toHaveBeenCalled()
  })
})
