import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { dexieStore } from './dexieStore'
import type { DiaryPreset, DiaryStamp, HealthTraining } from './schema'
import type { DiaryStore } from './store'

const require = createRequire(import.meta.url)
const { createDatabase } = require('../../../electron/database.cjs') as {
  createDatabase: (file: string) => {
    call: (method: string, args: unknown[]) => unknown
    close: () => void
  }
}

type Query = 'replaceSections' | 'diaryPresets' | 'stampsOfDay' | 'briefStampsOfDay'
  | 'trainingOfDay' | 'trainingsBetween' | 'latestTraining'

const day = '2026-11-11'
const nextDay = '2026-11-12'
const timestamps = { createdAt: 100, updatedAt: 200, deletedAt: null }
const stamp: DiaryStamp = {
  ...timestamps, id: 'z', code: 'A000001', dateKey: day, time: '08:00', content: '随记',
  images: [], tags: [],
}
const training: HealthTraining = {
  ...timestamps, id: 'z', code: 'B000001', dateKey: day, time: '08:00', kind: 'strength',
  title: '训练', exercises: [], durationMin: null, kcalBurned: null, feeling: null, note: '',
}
const preset: DiaryPreset = { ...timestamps, id: 'z', code: 'C000001', kind: 'person', name: 'Z' }

function ids(rows: { id: string }[]) {
  return rows.map(({ id }) => id)
}

describe.each(['SQLite', 'Dexie'])('%s 查询排序', (backend) => {
  let sqlite: ReturnType<typeof createDatabase> | null

  async function call<K extends Query>(method: K, ...args: Parameters<DiaryStore[K]>) {
    if (sqlite) return sqlite.call(method, args) as Awaited<ReturnType<DiaryStore[K]>>
    const query = dexieStore[method] as (...input: Parameters<DiaryStore[K]>) => ReturnType<DiaryStore[K]>
    return await query(...args)
  }

  beforeEach(async () => {
    sqlite = backend === 'SQLite' ? createDatabase(':memory:') : null
    if (!sqlite) await db.open()
  })

  afterEach(async () => {
    if (sqlite) sqlite.close()
    else await db.delete()
  })

  it('预设按分类、与语言无关的名称顺序和 ID 排序', async () => {
    await call('replaceSections', { diary: { entries: [], stamps: [], days: [], presets: [
      preset,
      { ...preset, id: 'a', code: 'C000002' },
      { ...preset, id: 'lowercase', code: 'C000003', name: 'a' },
      { ...preset, id: 'place', code: 'C000004', kind: 'place', name: 'A' },
      { ...preset, id: 'trash', code: 'C000005', name: 'A', deletedAt: 200 },
      { ...preset, id: 'supplementary', code: 'C000006', name: '𠮷' },
      { ...preset, id: 'bmp', code: 'C000007', name: 'Ａ' },
    ] } })
    expect(ids(await call('diaryPresets'))).toEqual(['a', 'z', 'lowercase', 'bmp', 'supplementary', 'place'])
  })

  it.each(['stampsOfDay', 'briefStampsOfDay'] as const)('%s 按时刻、创建时间和 ID 排序', async (method) => {
    await call('replaceSections', { diary: { entries: [], days: [], presets: [], stamps: [
      stamp,
      { ...stamp, id: 'm', code: 'A000002' },
      { ...stamp, id: 'a', code: 'A000003', createdAt: 150 },
      { ...stamp, id: 'early', code: 'A000004', time: '07:00', createdAt: 160 },
      { ...stamp, id: 'trash', code: 'A000005', deletedAt: 200 },
    ] } })
    expect(ids(await call(method, day))).toEqual(['early', 'm', 'z', 'a'])
  })

  const trainings = { training: { entries: [
    training,
    { ...training, id: 'm', code: 'B000002' },
    { ...training, id: 'b', code: 'B000003', createdAt: 150 },
    { ...training, id: 'a', code: 'B000004', createdAt: 150 },
    { ...training, id: 'early', code: 'B000005', time: '07:00', createdAt: 160 },
    { ...training, id: 'prior', code: 'B000006', dateKey: '2026-11-10', time: '23:00' },
    { ...training, id: 'trash', code: 'B000007', dateKey: nextDay, deletedAt: 200 },
  ] } }

  it('单日训练保留时刻和创建时间优先，同值按 ID 排序', async () => {
    await call('replaceSections', trainings)
    expect(ids(await call('trainingOfDay', day))).toEqual(['early', 'm', 'z', 'a', 'b'])
  })

  it('范围训练按日期、时刻、创建时间和 ID 排序', async () => {
    await call('replaceSections', trainings)
    expect(ids(await call('trainingsBetween', '2026-11-10', nextDay)))
      .toEqual(['prior', 'early', 'm', 'z', 'a', 'b'])
  })

  it('最新训练取上述顺序的最后一条活动记录', async () => {
    await call('replaceSections', trainings)
    expect((await call('latestTraining'))?.id).toBe('b')
  })
})
