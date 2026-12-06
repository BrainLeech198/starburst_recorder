import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  vi.restoreAllMocks()
  await db.delete()
})

describe('Dexie cloud outbox', () => {
  it('coalesces diary edits and does not let a stale acknowledgement clear a newer edit', async () => {
    await db.diaryEntries.add(entry)
    await dexieStore.updateContent(entry.id, 'first edit', [])
    const first = (await dexieStore.pendingCloudEntryChanges())[0]
    expect(first).toBeDefined()

    await dexieStore.updateContent(entry.id, 'latest edit', [])
    const pending = await dexieStore.pendingCloudEntryChanges()

    expect(pending).toHaveLength(1)
    expect(pending[0].record.content).toBe('latest edit')
    expect(pending[0].marker.changeId).not.toBe(first.marker.changeId)
    expect(await dexieStore.acknowledgeCloudChange(first.marker.key, first.marker.changeId)).toBe(false)
    expect(await dexieStore.pendingCloudEntryChanges()).toHaveLength(1)
    expect(await dexieStore.acknowledgeCloudChange(pending[0].marker.key, pending[0].marker.changeId)).toBe(true)
    expect(await dexieStore.pendingCloudEntryChanges()).toEqual([])
  })

  it('rolls back the diary edit if writing its outbox marker fails', async () => {
    await db.diaryEntries.add(entry)
    vi.spyOn(db.cloudOutbox, 'put').mockRejectedValue(new Error('queue write failed'))

    await expect(dexieStore.updateContent(entry.id, 'must roll back', []))
      .rejects.toThrow('queue write failed')
    expect(await db.diaryEntries.get(entry.id)).toEqual(entry)
    expect(await db.cloudOutbox.count()).toBe(0)
  })

  it('does not create a marker when the diary record does not exist', async () => {
    await dexieStore.updateContent(entry.id, 'missing row', [])
    expect(await dexieStore.pendingCloudEntryChanges()).toEqual([])
  })
})
