import { describe, expect, it, vi } from 'vitest'
import { emptyPayload } from '@/features/diary/diaryBackup'
import type { CloudSyncMergePlan } from './cloudSyncMerge'
import { applyCloudSyncMergeSafely, CloudSyncApplyGuardError, CloudSyncPartialApplyError } from './cloudSyncApply'

const plan: CloudSyncMergePlan = {
  status: 'ready', payload: emptyPayload(), databaseSections: {}, databaseDeletes: [],
  localStorageChanges: [], appliedChangeKeys: [], keptLocalKeys: [], conflicts: [],
}

describe('safe application of cloud sync batches', () => {
  it('exports and confirms the full local ZIP before database writes and localStorage updates', async () => {
    const events: string[] = []
    const result = await applyCloudSyncMergeSafely(plan, {
      snapshotName: '同步前快照',
      async exportLocalData() { events.push('export-local'); return emptyPayload() },
      async saveSnapshot(file) { events.push(`save:${file.filename.endsWith('.zip')}`); return { kind: 'downloaded' } },
      async confirmExternalSnapshot(_outcome, filename) {
        events.push(`confirm:${filename.endsWith('.zip')}`)
        return true
      },
      async applyDatabase() { events.push('database'); return 'db-ok' },
      async applyLocalStorage() { events.push('localStorage'); return 'prefs-ok' },
    })

    expect(events).toEqual(['export-local', 'save:true', 'confirm:true', 'database', 'localStorage'])
    expect(result.database).toBe('db-ok')
    expect(result.localStorage).toBe('prefs-ok')
  })

  it('does not mutate local state if the snapshot save is canceled or unconfirmed', async () => {
    const applyDatabase = vi.fn(async () => undefined)
    const applyLocalStorage = vi.fn(async () => undefined)
    const base = {
      snapshotName: '同步前快照',
      async exportLocalData() { return emptyPayload() },
      applyDatabase,
      applyLocalStorage,
    }

    await expect(applyCloudSyncMergeSafely(plan, {
      ...base,
      async saveSnapshot() { return { kind: 'canceled' } },
    })).rejects.toMatchObject<Partial<CloudSyncApplyGuardError>>({ code: 'snapshot_canceled' })

    await expect(applyCloudSyncMergeSafely(plan, {
      ...base,
      async saveSnapshot() { return { kind: 'downloaded' } },
      async confirmExternalSnapshot() { return false },
    })).rejects.toMatchObject<Partial<CloudSyncApplyGuardError>>({ code: 'snapshot_unconfirmed' })

    expect(applyDatabase).not.toHaveBeenCalled()
    expect(applyLocalStorage).not.toHaveBeenCalled()
  })

  it('rejects unresolved branches before creating a snapshot', async () => {
    const exportLocalData = vi.fn(async () => emptyPayload())
    await expect(applyCloudSyncMergeSafely({ status: 'conflicts-required', conflicts: [] }, {
      snapshotName: '同步前快照', exportLocalData,
      async saveSnapshot() { return { kind: 'saved' } },
      async applyDatabase() {}, async applyLocalStorage() {},
    })).rejects.toMatchObject<Partial<CloudSyncApplyGuardError>>({ code: 'unresolved_conflicts' })
    expect(exportLocalData).not.toHaveBeenCalled()
  })

  it('rechecks local state after save confirmation and before writes', async () => {
    const applyDatabase = vi.fn(async () => undefined)
    const applyLocalStorage = vi.fn(async () => undefined)
    await expect(applyCloudSyncMergeSafely(plan, {
      snapshotName: '同步前快照',
      async exportLocalData() { return emptyPayload() },
      async saveSnapshot() { return { kind: 'downloaded' } },
      async confirmExternalSnapshot() { return true },
      async validateBeforeApply() { return false },
      applyDatabase,
      applyLocalStorage,
    })).rejects.toMatchObject<Partial<CloudSyncApplyGuardError>>({ code: 'local_state_changed' })
    expect(applyDatabase).not.toHaveBeenCalled()
    expect(applyLocalStorage).not.toHaveBeenCalled()
  })

  it('reports when database writes committed but localStorage application failed', async () => {
    await expect(applyCloudSyncMergeSafely(plan, {
      snapshotName: '同步前快照',
      async exportLocalData() { return emptyPayload() },
      async saveSnapshot() { return { kind: 'saved' } },
      async applyDatabase() { return 'database-committed' },
      async applyLocalStorage() { throw new Error('storage unavailable') },
    })).rejects.toMatchObject<Partial<CloudSyncPartialApplyError>>({
      name: 'CloudSyncPartialApplyError', stage: 'local-storage', snapshotFilename: expect.stringContaining('.zip'),
    })
  })
})
