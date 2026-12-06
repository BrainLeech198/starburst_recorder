import { describe, expect, it } from 'vitest'
import { emptyPayload } from '@/features/diary/diaryBackup'
import type { CloudSyncChangeBatch } from './cloudSyncChangeArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import { planCloudSyncMerge } from './cloudSyncMerge'

function change(patch: Partial<CloudSyncPendingChange> = {}): CloudSyncPendingChange {
  return {
    source: 'database', key: 'diaryEntry:entry-1', entityType: 'diaryEntry', entityId: 'entry-1',
    changeId: 'cloud-change', changedAt: 10, operation: 'upsert',
    record: { id: 'entry-1', content: 'remote', images: [] },
    ...patch,
  }
}

function batch(...changes: CloudSyncPendingChange[]): CloudSyncChangeBatch {
  return { format: 'starburst-cloud-sync-change-batch', version: 1, sourceEpoch: 2, baseRevision: 1, changes }
}

describe('cloud sync merge planner', () => {
  it('requires an explicit branch choice for a key changed on both devices', () => {
    const local = emptyPayload()
    local.entries = [{ id: 'entry-1', code: 'abc1234', dateKey: '2026-12-06', content: 'local', images: [], tags: [], createdAt: 1, updatedAt: 2, deletedAt: null }]
    const pending = change({ changeId: 'local-change', record: local.entries[0] })
    const plan = planCloudSyncMerge(local, [batch(change())], [pending])
    expect(plan).toMatchObject({ status: 'conflicts-required', conflicts: [{ key: 'diaryEntry:entry-1' }] })
    expect(local.entries[0].content).toBe('local')
  })

  it('applies the remote choice and preserves unrelated local records', () => {
    const local = emptyPayload()
    local.entries = [
      { id: 'entry-1', code: 'abc1234', dateKey: '2026-12-06', content: 'local', images: [], tags: [], createdAt: 1, updatedAt: 2, deletedAt: null },
      { id: 'entry-2', code: 'def5678', dateKey: '2026-12-06', content: 'unrelated', images: [], tags: [], createdAt: 1, updatedAt: 1, deletedAt: null },
    ]
    const incoming = change({ record: { ...local.entries[0], content: 'remote' } })
    const plan = planCloudSyncMerge(local, [batch(incoming)], [change({ changeId: 'local-change' })], {
      'diaryEntry:entry-1': 'remote',
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    expect(plan.payload.entries.map((item) => [item.id, item.content])).toEqual([
      ['entry-1', 'remote'], ['entry-2', 'unrelated'],
    ])
    expect(plan.appliedChangeKeys).toEqual(['diaryEntry:entry-1'])
    expect(plan.keptLocalKeys).toEqual([])
  })

  it('keeps a local branch choice and applies remote hard deletes to the planned payload', () => {
    const local = emptyPayload()
    local.entries = [
      { id: 'entry-1', code: 'abc1234', dateKey: '2026-12-06', content: 'local', images: [], tags: [], createdAt: 1, updatedAt: 2, deletedAt: null },
      { id: 'entry-2', code: 'def5678', dateKey: '2026-12-06', content: 'to remove', images: [], tags: [], createdAt: 1, updatedAt: 1, deletedAt: null },
    ]
    const changes = batch(
      change({ key: 'diaryEntry:entry-1', entityId: 'entry-1', changeId: 'remote-1', record: { id: 'entry-1', content: 'remote' } }),
      change({ key: 'diaryEntry:entry-2', entityId: 'entry-2', changeId: 'remote-2', operation: 'delete', record: null }),
    )
    const plan = planCloudSyncMerge(local, [changes], [change({ changeId: 'local-1' })], {
      'diaryEntry:entry-1': 'local',
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    expect(plan.payload.entries.map((item) => item.id)).toEqual(['entry-1'])
    expect(plan.payload.entries[0].content).toBe('local')
    expect(plan.appliedChangeKeys).toEqual(['diaryEntry:entry-2'])
    expect(plan.keptLocalKeys).toEqual(['diaryEntry:entry-1'])
  })

  it('applies allowlisted preferences and rejects unknown localStorage keys', () => {
    const pref = change({
      source: 'localStorage', key: 'sb_locale', entityType: 'localStorage', entityId: 'sb_locale',
      operation: 'upsert', record: 'ja',
    })
    const plan = planCloudSyncMerge(emptyPayload(), [batch(pref)], [])
    expect(plan.status).toBe('ready')
    if (plan.status === 'ready') expect(plan.payload.prefs?.sb_locale).toBe('ja')

    const unsafe = change({
      source: 'localStorage', key: 'private_token', entityType: 'localStorage', entityId: 'private_token',
      operation: 'upsert', record: 'secret',
    })
    expect(() => planCloudSyncMerge(emptyPayload(), [batch(unsafe)], [])).toThrow('not allowed')
  })
})
