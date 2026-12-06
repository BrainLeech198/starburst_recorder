import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/core/db/db'
import { dexieStore } from '@/core/db/dexieStore'
import { markLocalCloudChange } from '@/core/db/localCloudOutbox'
import { acknowledgeCloudSyncChange, readCloudSyncPendingChanges } from './cloudSyncOutbox'

class MemoryStorage implements Storage {
  private values = new Map<string, string>()
  get length() { return this.values.size }
  clear() { this.values.clear() }
  getItem(key: string) { return this.values.get(key) ?? null }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  removeItem(key: string) { this.values.delete(key) }
  setItem(key: string, value: string) { this.values.set(key, String(value)) }
}

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

beforeEach(async () => {
  await db.delete()
  await db.open()
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(), configurable: true, writable: true,
  })
})

afterEach(async () => {
  await db.delete()
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

describe('cloud sync outbox facade', () => {
  it('combines database records and allowlisted localStorage snapshots', async () => {
    const entry = {
      id: '01JTESTDIARYENTRY0000000001',
      code: 'a1b2c3d',
      dateKey: '2026-12-06',
      createdAt: 1,
      updatedAt: 1,
      content: 'local diary',
      images: [],
      tags: [],
      deletedAt: null,
    }
    await db.diaryEntries.add(entry)
    markLocalCloudChange('sb_locale')
    localStorage.setItem('sb_locale', 'zh')
    localStorage.setItem('sb_cloud_token', 'excluded')

    const pending = await readCloudSyncPendingChanges(100, {
      pendingDatabase: (limit) => dexieStore.pendingCloudChanges(limit),
    })
    expect(pending.map((change) => change.source).sort()).toEqual(['database', 'localStorage'])
    expect(pending.find((change) => change.source === 'database')?.record).toMatchObject({ content: 'local diary' })
    expect(pending.find((change) => change.source === 'localStorage')?.record).toBe('zh')
    expect(pending.some((change) => change.key === 'sb_cloud_token')).toBe(false)
  })

  it('acknowledges local markers conditionally by change id', async () => {
    markLocalCloudChange('sb_locale')
    localStorage.setItem('sb_locale', 'zh')
    const dependencies = {
      pendingDatabase: (limit: number) => dexieStore.pendingCloudChanges(limit),
      acknowledgeDatabase: (key: string, changeId: string) => dexieStore.acknowledgeCloudChange(key, changeId),
    }
    const older = (await readCloudSyncPendingChanges(100, dependencies)).find((change) => change.source === 'localStorage')
    if (!older) throw new Error('expected a local change')

    markLocalCloudChange('sb_locale')
    localStorage.setItem('sb_locale', 'en')

    expect(await acknowledgeCloudSyncChange(older, dependencies)).toBe(false)
    expect((await readCloudSyncPendingChanges(100, dependencies)).find((change) => change.source === 'localStorage')?.record).toBe('en')
  })
})
