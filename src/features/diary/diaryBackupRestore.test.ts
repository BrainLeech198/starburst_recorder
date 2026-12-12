import 'fake-indexeddb/auto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { db as dexieDb } from '@/core/db/db'
import { dexieStore } from '@/core/db/dexieStore'
import type { DiaryEntry, DiaryStamp } from '@/core/db/schema'
import type { BackupData, BackupSections } from '@/core/db/store'
import { buildBackupZip, readBackupZip } from './diaryBackupArchive'

const require = createRequire(import.meta.url)
const { createDatabase } = require('../../../electron/database.cjs') as {
  createDatabase: (file: string) => {
    call: (method: string, args: unknown[]) => unknown
    close: () => void
  }
}

const entry: DiaryEntry = {
  id: 'e1',
  code: 'E000001',
  dateKey: '2026-10-30',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  content: '日记 [[img:img1]]',
  images: [{ id: 'img1', dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10 }],
  tags: [],
  deletedAt: null,
}
const trashed = { ...entry, id: 'e2', code: 'E000002', deletedAt: 1_700_000_001_000 }
const targetEntry = { ...entry, id: 'e3', code: 'E000003', content: '目标端旧日记' }
const stamp: DiaryStamp = { ...entry, id: 's1', code: 'S000001', time: '08:00' }
const targetExpense: BackupData['finance'][number] = {
  id: 'fi-target',
  code: 'F000001',
  dateKey: '2026-10-30',
  time: '12:34:56',
  kind: 'expense',
  category: 'food',
  name: '目标端收支',
  amount: 25,
  photos: [],
  note: '',
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
  deletedAt: null,
}

it.each([
  { direction: 'SQLite → Dexie', fromSqlite: true },
  { direction: 'Dexie → SQLite', fromSqlite: false },
])('$direction：只替换日记，保留图片、回收站标记与目标端收支', async ({ fromSqlite }) => {
  const dir = mkdtempSync(join(tmpdir(), 'starburst-zip-restore-'))
  try {
    const database = createDatabase(join(dir, 'test.sqlite'))
    try {
      await dexieDb.open()
      const sqlite = {
        exportAllData: () => database.call('exportAllData', []) as BackupData,
        replaceSections: (sections: BackupSections) => database.call('replaceSections', [sections]),
      }
      const [source, target] = fromSqlite ? [sqlite, dexieStore] : [dexieStore, sqlite]
      await source.replaceSections({
        diary: { entries: [entry, trashed], stamps: [stamp], days: [], presets: [] },
      })
      await target.replaceSections({
        diary: { entries: [targetEntry], stamps: [], days: [], presets: [] },
        finance: { entries: [targetExpense] },
      })

      const archive = buildBackupZip(await source.exportAllData(), '测试备份', ['diary'])
      const file = new Blob(Array.from(archive.chunks, (chunk) => Uint8Array.from(chunk).buffer))
      const result = await readBackupZip(file)
      expect(result.ok).toBe(true)
      const { entries, stamps, days, presets } = result.payload
      await target.replaceSections({ diary: { entries, stamps, days, presets } })

      const restored = await target.exportAllData()
      expect(restored.entries).toHaveLength(2)
      expect(restored.entries).toEqual(expect.arrayContaining([entry, trashed]))
      expect(restored.stamps).toEqual([stamp])
      expect(restored.finance).toEqual([targetExpense])
    } finally {
      database.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
    await dexieDb.delete()
  }
})
