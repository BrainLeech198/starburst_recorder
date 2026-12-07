import { describe, expect, it } from 'vitest'
import { createCloudSyncChangeArchive, readCloudSyncChangeBatch } from './cloudSyncChangeArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import { readBackupZipStream } from '@/features/diary/diaryBackupArchive'

function change(patch: Partial<CloudSyncPendingChange> = {}): CloudSyncPendingChange {
  return {
    source: 'database',
    key: 'diaryEntry:entry-1',
    entityType: 'diaryEntry',
    entityId: 'entry-1',
    changeId: 'change-1',
    changedAt: 10,
    operation: 'upsert',
    record: { id: 'entry-1', content: 'cloud delta' },
    ...patch,
  }
}

async function bytesOf(chunks: Iterable<Uint8Array>) {
  const parts = [...chunks]
  const bytes = new Uint8Array(parts.reduce((total, chunk) => total + chunk.byteLength, 0))
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.byteLength
  }
  return bytes
}

describe('cloud sync change ZIP', () => {
  it('round-trips a revision envelope and externalizes image data into ZIP media', async () => {
    const photo = 'data:image/png;base64,aGVsbG8='
    const file = createCloudSyncChangeArchive([
      change({ key: 'diaryEntry:entry-1', changedAt: 20, record: { id: 'entry-1', photo: { dataUrl: photo } } }),
      change({ key: 'sb_locale', source: 'localStorage', entityType: 'localStorage', entityId: 'sb_locale', changeId: 'change-2', changedAt: 10, record: 'zh' }),
    ], 3, 41, new Date('2026-12-06T00:00:00.000Z'))
    const bytes = await bytesOf(file.chunks)
    const archive = await readBackupZipStream(new Blob([bytes]).stream(), bytes.byteLength)

    // A change archive intentionally has no ordinary backup sections; regular import rejects it.
    expect(archive.ok).toBe(false)
    const batch = readCloudSyncChangeBatch(archive)
    expect(batch).toMatchObject({
      sourceEpoch: 3,
      baseRevision: 41,
      targetRevision: 42,
      capturedAt: Date.parse('2026-12-06T00:00:00.000Z'),
    })
    expect(batch.changes.map((item) => item.key)).toEqual(['sb_locale', 'diaryEntry:entry-1'])
    expect(batch.changes[1].record).toEqual({ id: 'entry-1', photo: { dataUrl: photo } })
  })

  it('rejects unsafe revisions, malformed changes, and duplicate entity keys', () => {
    expect(() => createCloudSyncChangeArchive([change()], 0, 0)).toThrow('Invalid cloud sync change batch')
    expect(() => createCloudSyncChangeArchive([change({ record: [] as unknown as Record<string, unknown> })], 1, 0))
      .toThrow('Invalid cloud sync change batch')
    expect(() => createCloudSyncChangeArchive([change(), change()], 1, 0))
      .toThrow('duplicate entity keys')
  })

  it('accepts legacy batches without markers and rejects mismatched target revisions', async () => {
    const legacy = createCloudSyncChangeArchive([change()], 3, 41, new Date('2026-12-06T00:00:00.000Z'), false)
    const legacyBytes = await bytesOf(legacy.chunks)
    const legacyArchive = await readBackupZipStream(new Blob([legacyBytes]).stream(), legacyBytes.byteLength)
    expect(readCloudSyncChangeBatch(legacyArchive)).toMatchObject({ sourceEpoch: 3, baseRevision: 41 })
    expect(readCloudSyncChangeBatch(legacyArchive).targetRevision).toBeUndefined()

    const current = createCloudSyncChangeArchive([change()], 3, 41, new Date('2026-12-06T00:00:00.000Z'))
    const currentBytes = await bytesOf(current.chunks)
    const currentArchive = await readBackupZipStream(new Blob([currentBytes]).stream(), currentBytes.byteLength)
    expect(() => readCloudSyncChangeBatch({
      ...currentArchive,
      archiveMetadata: { ...(currentArchive.archiveMetadata as Record<string, unknown>), targetRevision: 99 },
    })).toThrow('Invalid cloud sync change archive')
  })

  it('rejects a regular backup when the caller expects a change batch', async () => {
    const file = createCloudSyncChangeArchive([change()], 1, 0)
    const bytes = await bytesOf(file.chunks)
    const archive = await readBackupZipStream(new Blob([bytes]).stream(), bytes.byteLength)
    expect(() => readCloudSyncChangeBatch({ ...archive, archiveMetadata: undefined })).toThrow('Invalid cloud sync change archive')
  })
})
