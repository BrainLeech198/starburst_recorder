import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { dexieStore } from './dexieStore'
import type { DiaryEntry } from './schema'

const entry: DiaryEntry = {
  id: '01JTESTDIARYENTRY0000000001',
  code: 'a1b2c3d',
  dateKey: '2026-12-06',
  createdAt: 1,
  updatedAt: 1,
  content: 'old content',
  images: [],
  tags: [],
  deletedAt: null,
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(async () => {
  await db.delete()
})

describe('Dexie cloud outbox', () => {
  it('persists local cloud transport state outside backup data', async () => {
    await dexieStore.setCloudSyncState('upload-checkpoint', '{"resume":true}')
    expect(await dexieStore.getCloudSyncState('upload-checkpoint')).toBe('{"resume":true}')
    await dexieStore.deleteCloudSyncState('upload-checkpoint')
    expect(await dexieStore.getCloudSyncState('upload-checkpoint')).toBeNull()
  })

  it('coalesces diary edits and does not let a stale acknowledgement clear a newer edit', async () => {
    await db.diaryEntries.add(entry)
    await db.cloudOutbox.clear()
    await dexieStore.updateContent(entry.id, 'first edit', [])
    const first = (await dexieStore.pendingCloudEntryChanges())[0]
    if (!first) throw new Error('expected first diary change')

    await dexieStore.updateContent(entry.id, 'latest edit', [])
    const pending = await dexieStore.pendingCloudEntryChanges()

    expect(pending).toHaveLength(1)
    expect(pending[0].record?.content).toBe('latest edit')
    expect(pending[0].marker.changeId).not.toBe(first.marker.changeId)
    expect(await dexieStore.acknowledgeCloudChange(first.marker.key, first.marker.changeId)).toBe(false)
    expect(await dexieStore.pendingCloudEntryChanges()).toHaveLength(1)
    expect(await dexieStore.acknowledgeCloudChange(pending[0].marker.key, pending[0].marker.changeId)).toBe(true)
    expect(await dexieStore.pendingCloudEntryChanges()).toEqual([])
  })

  it('does not create a marker when the diary record does not exist', async () => {
    await dexieStore.updateContent(entry.id, 'missing row', [])
    expect(await dexieStore.pendingCloudEntryChanges()).toEqual([])
  })

  it('tracks bulk inserts and hard deletion as an upsert followed by a tombstone', async () => {
    await db.diaryEntries.bulkPut([entry])
    const inserted = (await dexieStore.pendingCloudEntryChanges())[0]
    expect(inserted.marker.operation).toBe('upsert')

    await db.diaryEntries.delete(entry.id)
    const deleted = (await dexieStore.pendingCloudEntryChanges())[0]
    expect(deleted.marker.operation).toBe('delete')
    expect(deleted.record).toBeNull()
  })

  it('tracks table clear operations as tombstones for each prior record', async () => {
    await db.diaryEntries.bulkPut([entry])
    await db.cloudOutbox.clear()

    await db.diaryEntries.clear()
    const deleted = await dexieStore.pendingCloudEntryChanges()

    expect(deleted).toHaveLength(1)
    expect(deleted[0].marker.operation).toBe('delete')
    expect(deleted[0].record).toBeNull()
  })

  it('applies remote upserts and hard deletes with outbox cleanup in the same transaction', async () => {
    const removed = { ...entry, id: '01JTESTDIARYENTRY0000000002', code: 'd4e5f6g', content: 'remove' }
    await db.diaryEntries.bulkPut([entry, removed])
    await db.cloudOutbox.clear()

    await dexieStore.applyCloudSyncChanges({
      diary: {
        entries: [{ ...entry, content: 'remote version', updatedAt: 3 }],
        stamps: [], days: [], presets: [],
      },
    }, [{ entityType: 'diaryEntry', entityId: removed.id }], ['diaryEntry:' + entry.id, 'diaryEntry:' + removed.id])

    expect((await db.diaryEntries.get(entry.id))?.content).toBe('remote version')
    expect(await db.diaryEntries.get(removed.id)).toBeUndefined()
    expect(await dexieStore.pendingCloudChanges()).toEqual([])
  })

  it('reads the latest snapshot for non-diary database entities', async () => {
    await db.diaryDays.put({ dateKey: '2026-12-05', weather: 'rain', updatedAt: 5 })
    const pending = await dexieStore.pendingCloudChanges()

    expect(pending).toHaveLength(1)
    expect(pending[0]).toMatchObject({
      marker: { entityType: 'diaryDay', entityId: '2026-12-05', operation: 'upsert' },
      record: { dateKey: '2026-12-05', weather: 'rain' },
    })
  })
})
