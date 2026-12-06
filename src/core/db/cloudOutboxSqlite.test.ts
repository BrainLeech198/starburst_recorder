import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DiaryEntry } from './schema'

const require = createRequire(import.meta.url)
interface TestDatabase {
  file: string
  call: (method: string, args: unknown[]) => unknown
  close: () => void
}

const { createDatabase } = require('../../../electron/database.cjs')

const entry: DiaryEntry = {
  id: 'e1',
  code: 'a1b2c3d',
  dateKey: '2026-12-06',
  createdAt: 1,
  updatedAt: 1,
  content: 'old content',
  images: [],
  tags: [],
  deletedAt: null,
}

let dir = ''
let database: TestDatabase

function call<T>(method: string, ...args: unknown[]): T {
  return database.call(method, args) as T
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'starburst-outbox-'))
  database = createDatabase(join(dir, 'test.sqlite'))
  call('insertEntry', entry)
  const initial = call<Array<{ marker: { key: string; changeId: string } }>>('pendingCloudEntryChanges', 100)
  for (const change of initial) call('acknowledgeCloudChange', change.marker.key, change.marker.changeId)
})

afterEach(() => {
  database.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('SQLite cloud outbox', () => {
  it('persists local cloud transport state outside backup data', () => {
    call('setCloudSyncState', 'upload-checkpoint', '{"resume":true}')
    expect(call('getCloudSyncState', 'upload-checkpoint')).toBe('{"resume":true}')
    call('deleteCloudSyncState', 'upload-checkpoint')
    expect(call('getCloudSyncState', 'upload-checkpoint')).toBeNull()
  })

  it('coalesces edits and only acknowledges the current change id', () => {
    call('updateContent', entry.id, 'first edit', [])
    const first = call<Array<{ marker: { key: string; changeId: string }; record: DiaryEntry }>>(
      'pendingCloudEntryChanges', 100,
    )[0]

    call('updateContent', entry.id, 'latest edit', [])
    const pending = call<Array<{ marker: { key: string; changeId: string }; record: DiaryEntry }>>(
      'pendingCloudEntryChanges', 100,
    )

    expect(pending).toHaveLength(1)
    expect(pending[0].record.content).toBe('latest edit')
    expect(call<boolean>('acknowledgeCloudChange', first.marker.key, first.marker.changeId)).toBe(false)
    expect(call<boolean>('acknowledgeCloudChange', pending[0].marker.key, pending[0].marker.changeId)).toBe(true)
    expect(call('pendingCloudEntryChanges', 100)).toEqual([])
  })

  it('rolls back the diary edit if inserting the outbox marker fails', () => {
    const direct = new DatabaseSync(database.file)
    direct.exec(`CREATE TRIGGER reject_outbox BEFORE INSERT ON cloudOutbox
      BEGIN SELECT RAISE(ABORT, 'queue write failed'); END`)

    try {
      expect(() => call('updateContent', entry.id, 'must roll back', []))
        .toThrow('queue write failed')
      expect(call<DiaryEntry>('entryByCode', entry.code).content).toBe('old content')
      expect(call('pendingCloudEntryChanges', 100)).toEqual([])
    } finally {
      direct.close()
    }
  })

  it('preserves a hard-delete marker after the record has been purged', () => {
    call('purgeEntry', entry.id)
    const pending = call<Array<{ marker: { operation: string }; record: DiaryEntry | null }>>(
      'pendingCloudEntryChanges', 100,
    )
    expect(pending).toHaveLength(1)
    expect(pending[0].marker.operation).toBe('delete')
    expect(pending[0].record).toBeNull()
  })

  it('applies remote upserts and hard deletes with outbox cleanup in one transaction', () => {
    const removed = { ...entry, id: 'e2', code: 'd4e5f6g', content: 'remove' }
    call('insertEntry', removed)
    call('acknowledgeCloudChange', 'diaryEntry:e2', call<Array<{ marker: { key: string; changeId: string } }>>(
      'pendingCloudChanges', 100,
    ).find((item) => item.marker.key === 'diaryEntry:e2')!.marker.changeId)

    call('applyCloudSyncChanges', {
      diary: { entries: [{ ...entry, content: 'remote version', updatedAt: 3 }], stamps: [], days: [], presets: [] },
    }, [{ entityType: 'diaryEntry', entityId: 'e2' }], ['diaryEntry:e1', 'diaryEntry:e2'])

    expect(call<DiaryEntry>('entryByCode', entry.code).content).toBe('remote version')
    expect(call<DiaryEntry | undefined>('entryByCode', removed.code)).toBeUndefined()
    expect(call('pendingCloudChanges', 100)).toEqual([])
  })

  it('reads the current snapshot of non-diary entities', () => {
    call('setWeather', '2026-12-05', 'rain')
    const pending = call<Array<{ marker: { entityType: string }; record: { dateKey: string; weather: string } }>>(
      'pendingCloudChanges', 100,
    )

    expect(pending).toHaveLength(1)
    expect(pending[0]).toMatchObject({
      marker: { entityType: 'diaryDay', entityId: '2026-12-05', operation: 'upsert' },
      record: { dateKey: '2026-12-05', weather: 'rain' },
    })
  })
})
