import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCloudOutboxMarker } from './cloudOutbox'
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
})

afterEach(() => {
  database.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('SQLite cloud outbox', () => {
  it('coalesces edits and only acknowledges the current change id', () => {
    const firstMarker = createCloudOutboxMarker('diaryEntry', entry.id, 10)
    call('updateContent', entry.id, 'first edit', [], firstMarker)
    const first = call<Array<{ marker: { key: string; changeId: string }; record: DiaryEntry }>>(
      'pendingCloudEntryChanges', 100,
    )[0]

    const latestMarker = createCloudOutboxMarker('diaryEntry', entry.id, 20)
    call('updateContent', entry.id, 'latest edit', [], latestMarker)
    const pending = call<Array<{ marker: { key: string; changeId: string }; record: DiaryEntry }>>(
      'pendingCloudEntryChanges', 100,
    )

    expect(pending).toHaveLength(1)
    expect(pending[0].record.content).toBe('latest edit')
    expect(call<boolean>('acknowledgeCloudChange', first.marker.key, first.marker.changeId)).toBe(false)
    expect(call<boolean>('acknowledgeCloudChange', latestMarker.key, latestMarker.changeId)).toBe(true)
    expect(call('pendingCloudEntryChanges', 100)).toEqual([])
  })

  it('rolls back the diary edit if inserting the outbox marker fails', () => {
    const marker = createCloudOutboxMarker('diaryEntry', entry.id, 10)
    const direct = new DatabaseSync(database.file)
    direct.exec(`CREATE TRIGGER reject_outbox BEFORE INSERT ON cloudOutbox
      BEGIN SELECT RAISE(ABORT, 'queue write failed'); END`)

    try {
      expect(() => call('updateContent', entry.id, 'must roll back', [], marker))
        .toThrow('queue write failed')
      expect(call<DiaryEntry>('entryByCode', entry.code).content).toBe('old content')
      expect(call('pendingCloudEntryChanges', 100)).toEqual([])
    } finally {
      direct.close()
    }
  })
})
