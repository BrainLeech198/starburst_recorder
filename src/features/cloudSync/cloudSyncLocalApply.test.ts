import { afterEach, describe, expect, it, vi } from 'vitest'
import { ASSISTANT_SESSIONS_STORAGE_KEY } from '@/features/assistant/assistantChatStore'
import { emptyPayload } from '@/features/diary/diaryBackup'
import { markLocalCloudChange, pendingLocalCloudChanges } from '@/core/db/localCloudOutbox'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import { planCloudSyncMerge } from './cloudSyncMerge'
import { applyCloudSyncLocalStorageChanges } from './cloudSyncLocalApply'

vi.mock('@/core/db', () => ({ store: { applyCloudSyncChanges: vi.fn() } }))

function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, String(value)) },
    removeItem: (key: string) => { values.delete(key) },
    clear: () => values.clear(),
  } as Storage
}

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

afterEach(() => {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

function remoteChange(key: string, record: string): CloudSyncPendingChange {
  return {
    source: 'localStorage', key, entityType: 'localStorage', entityId: key,
    changeId: `remote-${key}`, changedAt: 1, operation: 'upsert', record,
  }
}

describe('apply verified cloud localStorage changes', () => {
  it('applies preferences and assistant sessions without echoing cloud writes to the outbox', async () => {
    const storage = fakeStorage({ sb_locale: 'zh' })
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
    markLocalCloudChange('sb_locale', 'upsert', storage)
    markLocalCloudChange(ASSISTANT_SESSIONS_STORAGE_KEY, 'upsert', storage)
    const cloudSessions = JSON.stringify({
      current: 'remote-chat',
      sessions: [{
        id: 'remote-chat', title: 'Remote', createdAt: 1, updatedAt: 2,
        messages: [{ id: 'remote-message', role: 'user', content: 'from phone', at: 1 }],
      }],
    })
    const plan = planCloudSyncMerge(emptyPayload(), [{
      format: 'starburst-cloud-sync-change-batch', version: 1, sourceEpoch: 2, baseRevision: 0,
      changes: [remoteChange('sb_locale', 'ja'), remoteChange(ASSISTANT_SESSIONS_STORAGE_KEY, cloudSessions)],
    }], [])

    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') throw new Error('expected a valid merge plan')
    const result = await applyCloudSyncLocalStorageChanges(plan)

    expect(result.preferenceCount).toBe(1)
    expect(storage.getItem('sb_locale')).toBe('ja')
    expect(JSON.parse(storage.getItem(ASSISTANT_SESSIONS_STORAGE_KEY) ?? '{}').sessions[0].id).toBe('remote-chat')
    expect(pendingLocalCloudChanges(['sb_locale', ASSISTANT_SESSIONS_STORAGE_KEY], storage)).toEqual([])
  })
})
