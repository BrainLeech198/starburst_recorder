/**
 * 桌面端（SQLite）的分块导入：导出 → 原样写回，记录必须一字不差。
 *
 * 0.5.0 之前的 `writeSections` 漏绑了 images 列，替换导入直接炸在
 * NOT NULL constraint failed: diaryEntries.images；只导随记时参数整体错位，
 * 图片被写成时间戳。这层测试盯的就是「绑定参数与 SQL 列数对不齐」这类毛病。
 */
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { countRecords, type TableTotals } from './store'
import type {
  DiaryEntry,
  DiaryImage,
  DiaryStamp,
  HealthFood,
  HealthIntake,
  HealthMeasurement,
  HealthTraining,
  ScheduleItem,
} from './schema'
import { pickProfile } from './normalize'

const require = createRequire(import.meta.url)
const { createDatabase } = require('../../../electron/database.cjs') as {
  createDatabase: (file: string) => {
    call: (method: string, args: unknown[]) => unknown
    close: () => void
  }
}

const image: DiaryImage = {
  id: 'img1',
  dataUrl: 'data:image/png;base64,AAAA',
  width: 10,
  height: 10,
}

const entry: DiaryEntry = {
  id: 'e1',
  code: 'E000001',
  dateKey: '2026-10-30',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  content: '日记 [[img:img1]]',
  images: [image],
  tags: [],
  deletedAt: null,
}

const stamp: DiaryStamp = {
  id: 's1',
  code: 'S000001',
  dateKey: '2026-10-30',
  time: '08:00',
  content: '随记 [[img:img1]]',
  images: [image],
  tags: [],
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  deletedAt: null,
}

let dir = ''
let db: ReturnType<typeof createDatabase>

function call<T>(method: string, ...args: unknown[]): T {
  return db.call(method, args) as T
}

function exportAll() {
  return call<{ entries: DiaryEntry[]; stamps: DiaryStamp[] }>('exportAllData')
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'starburst-import-'))
  db = createDatabase(join(dir, 'test.sqlite'))
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('桌面端 SQLite 分块导入', () => {
  it('moves sleep and rejects an occupied or stale wake day without losing either row', () => {
    const sleep = {
      id: 'sleep-1', code: 'e000001', dateKey: '2026-10-28', bedtime: '23:00', wakeTime: '07:00',
      createdAt: 11, updatedAt: 12, deepMinutes: 110, naps: [{ start: '12:00', end: '12:25' }],
    }
    call('saveHealthSleep', sleep)
    call('saveHealthSleep', { ...sleep, id: 'sleep-2', code: 'e000002', dateKey: '2026-10-30' })
    expect(call('saveHealthSleep', { ...sleep, dateKey: '2026-10-30' }, { dateKey: sleep.dateKey, updatedAt: 12 })).toBeUndefined()
    expect(call('saveHealthSleep', { ...sleep, dateKey: '2026-10-29' }, { dateKey: sleep.dateKey, updatedAt: 9 })).toBeUndefined()
    expect(call('sleepOfDay', sleep.dateKey)).toMatchObject(sleep)
    expect(call('sleepOfDay', '2026-10-30')).toMatchObject({ id: 'sleep-2' })
    const moved = { ...sleep, dateKey: '2026-10-29', updatedAt: 13 }
    expect(call('saveHealthSleep', moved, { dateKey: sleep.dateKey, updatedAt: 12 })).toMatchObject(moved)
    expect(call('sleepOfDay', sleep.dateKey)).toBeUndefined()
    expect(call('sleepOfDay', moved.dateKey)).toMatchObject(moved)
    expect(call('saveHealthSleep', { ...moved, id: 'sleep-3' }, null)).toBeUndefined()
  })

  it('rejects a stale guarded health profile write', () => {
    const profile = { id: 'me', updatedAt: 12, weighIns: [{ dateKey: '2026-10-28', weightKg: 70, createdAt: 11 }] }
    call('saveHealthProfile', profile)
    expect(call('saveHealthProfile', { ...profile, weighIns: [], updatedAt: 13 }, 10)).toBeUndefined()
    expect(call('healthProfile')).toMatchObject(profile)
  })
  it('编辑食物并同步时重算直接摄入与套餐成分快照', () => {
    const food: HealthFood = {
      id: 'f1',
      code: 'F000001',
      name: '米饭',
      tags: [],
      kcal: 116,
      protein: 2.6,
      carbs: 25.9,
      fat: 0.3,
      servingName: null,
      servingGrams: null,
      photo: null,
      createdAt: 100,
      updatedAt: 100,
      deletedAt: null,
    }
    call('saveHealthFood', food)
    const direct: HealthIntake = {
      id: 'i1',
      code: 'D000001',
      dateKey: '2026-11-11',
      time: '12:00',
      foodId: food.id,
      name: food.name,
      grams: 150,
      kcal: 174,
      protein: 3.9,
      carbs: 38.9,
      fat: 0.5,
      source: 'library',
      createdAt: 200,
      updatedAt: 200,
      deletedAt: null,
    }
    const meal: HealthIntake = {
      ...direct,
      id: 'i2',
      code: 'D000002',
      foodId: null,
      name: '米饭套餐',
      grams: 250,
      kcal: 274,
      protein: 8.9,
      carbs: 58.9,
      fat: 5.5,
      components: [
        { foodId: food.id, name: food.name, grams: 150, kcal: 174, protein: 3.9, carbs: 38.9, fat: 0.5 },
        { foodId: 'egg', name: '鸡蛋', grams: 100, kcal: 100, protein: 5, carbs: 20, fat: 5 },
      ],
    }
    call('insertIntake', direct)
    call('insertIntake', meal)

    const result = call<{ intakes: number }>('saveHealthFoodAndSyncIntakes', {
      ...food,
      name: '熟米饭',
      kcal: 140,
      protein: 3,
      carbs: 30,
      fat: 0.4,
      updatedAt: 400,
    })

    expect(result.intakes).toBe(2)
    const rows = call<HealthIntake[]>('intakesOfDay', '2026-11-11')
    expect(rows.find((row) => row.id === 'i1')).toMatchObject({
      name: '熟米饭',
      grams: 150,
      kcal: 210,
      protein: 4.5,
      carbs: 45,
      fat: 0.6,
    })
    expect(rows.find((row) => row.id === 'i2')).toMatchObject({
      name: '米饭套餐',
      kcal: 310,
      protein: 9.5,
      carbs: 65,
      fat: 5.6,
    })
    expect(rows.find((row) => row.id === 'i2')?.components?.[0]).toMatchObject({
      name: '熟米饭',
      kcal: 210,
      carbs: 45,
    })
  })

  it('健康分区腰围测量按日期覆盖并原样恢复', () => {
    const item: HealthMeasurement = {
      dateKey: '2026-11-13', waistCm: 74, abdomenCm: null, chestCm: 96,
      upperArmCm: null, thighCm: null, calfCm: null, neckCm: 36, bodyFatPct: null,
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000, deletedAt: null,
    }
    call('saveHealthMeasurement', item)
    const before = call<{ measurements: HealthMeasurement[] }>('exportAllData')
    expect(before.measurements).toHaveLength(1)
    expect(before.measurements[0]).toMatchObject({ dateKey: item.dateKey, waistCm: item.waistCm })
    call('replaceSections', { health: { profile: null, foods: [], meals: [], intakes: [], sleeps: [], measurements: before.measurements } })
    const after = call<{ measurements: HealthMeasurement[] }>('exportAllData')
    expect(after.measurements).toEqual(before.measurements)
  })

  it('将旧腰围表迁移为可选测量字段并保留原记录', () => {
    db.close()
    const legacyFile = join(dir, 'legacy.sqlite')
    const legacy = new DatabaseSync(legacyFile)
    legacy.exec(`
      CREATE TABLE healthMeasurements (
        dateKey TEXT PRIMARY KEY, waistCm REAL NOT NULL,
        createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER
      );
      INSERT INTO healthMeasurements VALUES ('2026-11-12', 74, 1, 2, NULL);
    `)
    legacy.close()
    db = createDatabase(legacyFile)

    const migrated = call<HealthMeasurement[]>('measurementsBetween', '2026-11-01', '2026-11-30')
    expect(migrated).toHaveLength(1)
    expect(migrated[0]).toMatchObject({ dateKey: '2026-11-12', waistCm: 74, chestCm: null })

    call('saveHealthMeasurement', {
      dateKey: '2026-11-13', waistCm: null, abdomenCm: null, chestCm: 96,
      upperArmCm: null, thighCm: null, calfCm: null, neckCm: null, bodyFatPct: null,
      createdAt: 3, updatedAt: 4, deletedAt: null,
    })
    expect(call<HealthMeasurement[]>('measurementsBetween', '2026-11-01', '2026-11-30')[1])
      .toMatchObject({ dateKey: '2026-11-13', waistCm: null, chestCm: 96 })
  })

  it('旧健康档案自动补目标与训练计划字段，档案数据仍可读写', () => {
    db.close()
    const legacyFile = join(dir, 'legacy-profile.sqlite')
    const legacy = new DatabaseSync(legacyFile)
    legacy.exec(`
      CREATE TABLE healthProfile (
        id TEXT PRIMARY KEY, sex TEXT, age REAL, heightCm REAL, weightKg REAL,
        weightAt INTEGER, activity TEXT, tdee REAL, targetKcal REAL, proteinTarget REAL,
        plan TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', weighDay INTEGER,
        weighTime TEXT NOT NULL DEFAULT '07:00', weighIns TEXT NOT NULL DEFAULT '[]',
        idealBedtime TEXT NOT NULL DEFAULT '23:00', idealWakeTime TEXT NOT NULL DEFAULT '07:00',
        updatedAt INTEGER NOT NULL
      );
      INSERT INTO healthProfile (id, heightCm, weightKg, updatedAt) VALUES ('me', 176, 63, 1);
    `)
    legacy.close()
    db = createDatabase(legacyFile)

    const previous = call<NonNullable<ReturnType<typeof pickProfile>>>('healthProfile')
    expect(previous).toMatchObject({ heightCm: 176, weightKg: 63, goals: [] })
    expect(previous.trainingPlan).toBeUndefined()
    const next = pickProfile({
      ...previous,
      goals: [{ id: 'goal-weight', type: 'weightRange', minValue: 60, maxValue: 68 }],
      trainingPlan: {
        enabled: false, weeklyDays: [1, 3], time: '20:00', nudgeAfterDays: 3,
        templates: [{
          id: 'template-push', name: '推日', kind: 'strength', title: '推', durationMin: null,
          exercises: [{
            id: 'ex1', name: '俯卧撑', kind: 'strength', muscle: 'chest',
            sets: [{ reps: 10, weightKg: null, durationSec: null, restSec: null, rpe: null }],
            durationMin: null, distanceKm: null, note: '',
          }],
        }],
      },
    })
    if (!next) throw new Error('测试档案准备失败')
    call('saveHealthProfile', next)
    expect(call<NonNullable<ReturnType<typeof pickProfile>>>('healthProfile')).toMatchObject({
      goals: [{ id: 'goal-weight' }],
      trainingPlan: { templates: [{ id: 'template-push', name: '推日' }] },
  })
  })

  it('只删除身体档案，保存的快照可恢复称重历史', () => {
    call('insertEntry', entry)
    const initial = pickProfile({
      weighIns: [{ dateKey: '2026-10-30', weightKg: 70, createdAt: 1 }],
      goals: [{
        id: 'goal-waist', type: 'waistMax', targetValue: 80, enabled: true,
        createdAt: 1, updatedAt: 2,
      }],
    })
    if (!initial) throw new Error('测试档案准备失败')
    call('saveHealthProfile', initial)
    const previous = call<NonNullable<ReturnType<typeof pickProfile>>>('healthProfile')
    expect(previous.goals).toHaveLength(1)
    call('deleteHealthProfile')
    expect(call('healthProfile')).toBeUndefined()
    expect(exportAll().entries).toHaveLength(1)
    call('saveHealthProfile', previous)
    expect(call<NonNullable<ReturnType<typeof pickProfile>>>('healthProfile').weighIns).toEqual(previous.weighIns)
  })

  it('替换导入保留日记与随记的图片', () => {
    call('insertEntry', entry)
    call('insertStamp', stamp)
    const before = exportAll()

    call('replaceSections', {
      diary: { entries: before.entries, stamps: before.stamps, days: [], presets: [] },
    })

    const after = exportAll()
    expect(after.entries[0].images).toEqual([image])
    expect(after.stamps[0].images).toEqual([image])
    expect(after.entries[0].content).toBe(entry.content)
    expect(after.stamps[0].content).toBe(stamp.content)
    expect(after.stamps[0].updatedAt).toBe(stamp.updatedAt)
  })

  it('只导随记时不会把参数错位写进图片列', () => {
    call('insertStamp', stamp)
    const before = exportAll()

    call('replaceSections', { diary: { entries: [], stamps: before.stamps, days: [], presets: [] } })

    const after = exportAll()
    expect(after.stamps[0].images).toEqual([image])
    expect(after.stamps[0].createdAt).toBe(stamp.createdAt)
    expect(after.stamps[0].deletedAt).toBeNull()
  })

  it('合并导入同样保留图片，回收站里的行也不例外', () => {
    const trashed = { ...entry, id: 'e2', code: 'E000002', deletedAt: 1_700_000_001_000 }
    call('insertEntry', entry)

    call('importSections', {
      diary: { entries: [entry, trashed], stamps: [stamp], days: [], presets: [] },
    })

    const after = exportAll()
    const byId = new Map(after.entries.map((row) => [row.id, row]))
    expect(byId.get('e1')?.images).toEqual([image])
    expect(byId.get('e2')?.images).toEqual([image])
    expect(byId.get('e2')?.deletedAt).toBe(trashed.deletedAt)
    expect(after.stamps[0].images).toEqual([image])
  })

  it('健康分块往返后照片与字段都还在', () => {
    const savedFood = call<{ tags: string[] }>('saveHealthFood', {
      id: 'f1',
      code: 'F000001',
      name: '米饭',
      tags: ['主食', '常备'],
      kcal: 116,
      protein: 2.6,
      carbs: 25.9,
      fat: 0.3,
      servingName: '碗',
      servingGrams: 150,
      photo: 'data:image/png;base64,BBBB',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    })
    expect(savedFood.tags).toEqual(['主食', '常备'])
    call('saveHealthMeal', {
      id: 'm1',
      name: '米饭套餐',
      items: [{ foodId: 'f1', grams: 150 }],
      photo: 'data:image/png;base64,CCCC',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    })
    const before = call<{
      profile: unknown
      foods: unknown[]
      meals: unknown[]
      intakes: unknown[]
      sleeps: unknown[]
    }>('exportAllData')

    call('replaceSections', {
      health: {
        profile: null,
        foods: before.foods,
        meals: before.meals,
        intakes: before.intakes,
        sleeps: before.sleeps,
      },
    })

    const after = call<{
      foods: Array<{ photo: string | null; tags: string[] }>
      meals: Array<{ photo: string | null; items: unknown[] }>
    }>('exportAllData')
    expect(after.foods[0].photo).toBe('data:image/png;base64,BBBB')
    expect(after.foods[0].tags).toEqual(['主食', '常备'])
    expect(after.meals[0].photo).toBe('data:image/png;base64,CCCC')
    expect(after.meals[0].items).toEqual([{ foodId: 'f1', grams: 150 }])
  })

  it('睡眠分块往返后小憩与分期一次不丢', () => {
    const naps = [
      { start: '13:00', end: '13:40' },
      { start: '17:10', end: '17:30' },
    ]
    call('saveHealthSleep', {
      id: 'sl1',
      code: 'A000001',
      dateKey: '2026-11-01',
      bedtime: '23:10',
      wakeTime: '07:05',
      quality: 4,
      deepMinutes: 119,
      lightMinutes: 300,
      remMinutes: 58,
      wakeEvents: [{ time: '01:09', minutes: 5, estimated: true }],
      stageEvents: [
        { start: '23:10', end: '01:09', stage: 'deep' },
        { start: '01:09', end: '01:14', stage: 'awake', estimated: true },
        { start: '01:14', end: '07:05', stage: 'light' },
      ],
      naps,
      wakeCount: null,
      wakeMinutes: null,
      note: '午后补觉',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    })
    const before = call<{ sleeps: unknown[] }>('exportAllData')

    call('replaceSections', {
      health: {
        profile: null,
        foods: [],
        meals: [],
        intakes: [],
        sleeps: before.sleeps,
      },
    })

    const after = call<{
      sleeps: Array<{
        naps: unknown
        deepMinutes: number | null
        lightMinutes: number | null
        remMinutes: number | null
        stageEvents: unknown
        wakeEvents: unknown
      }>
    }>('exportAllData')
    expect(after.sleeps[0].naps).toEqual(naps)
    expect(after.sleeps[0].deepMinutes).toBe(119)
    expect(after.sleeps[0].lightMinutes).toBe(300)
    expect(after.sleeps[0].remMinutes).toBe(58)
    expect(after.sleeps[0].stageEvents).toEqual([
      { start: '23:10', end: '01:09', stage: 'deep' },
      { start: '01:09', end: '01:14', stage: 'awake', estimated: true },
      { start: '01:14', end: '07:05', stage: 'light' },
    ])
    expect(after.sleeps[0].wakeEvents).toEqual([{ time: '01:09', minutes: 5, estimated: true }])
  })

  it('训练分块往返后动作、每组数字与空值都还在', () => {
    const training: HealthTraining = {
      id: 'tr1',
      code: 'T000001',
      dateKey: '2026-11-01',
      time: '19:30',
      kind: 'strength',
      title: '推日',
      exercises: [
        {
          id: 'ex1',
          name: '卧推',
          kind: 'strength',
          muscle: 'chest',
          sets: [
            { reps: 8, weightKg: 40, durationSec: null, restSec: 90, rpe: 8 },
            { reps: 8, weightKg: 40, durationSec: null, restSec: null, rpe: null },
            { reps: 6, weightKg: 42.5, durationSec: null, restSec: null, rpe: 9, loadMode: 'weighted' },
            { reps: 10, weightKg: 50, durationSec: null, restSec: null, rpe: null, loadMode: 'assisted' },
            { reps: 10, weightKg: null, durationSec: null, restSec: null, rpe: null, loadMode: 'bodyweight' },
          ],
          durationMin: null,
          distanceKm: null,
          note: '',
        },
        {
          id: 'ex2',
          name: '跑步',
          kind: 'cardio',
          muscle: 'cardio',
          sets: [
            { reps: null, weightKg: null, durationSec: 1200, restSec: null, rpe: null },
            { reps: null, weightKg: null, durationSec: null, restSec: null, rpe: null },
          ],
          durationMin: 20,
          distanceKm: 3.5,
          note: '慢跑',
        },
      ],
      durationMin: 45,
      kcalBurned: null,
      feeling: 4,
      note: '状态不错',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    }
    call('saveHealthTraining', training)
    const before = call<{ trainings: HealthTraining[] }>('exportAllData')
    expect(before.trainings[0].exercises).toHaveLength(2)
    expect(before.trainings[0].exercises[0].sets).toEqual(training.exercises[0].sets)

    call('replaceSections', {
      health: {
        profile: null,
        foods: [],
        meals: [],
        intakes: [],
        sleeps: [],
        trainings: before.trainings,
      },
    })

    const after = call<{ trainings: HealthTraining[] }>('exportAllData')
    expect(after.trainings).toHaveLength(1)
    expect(after.trainings[0]).toEqual(before.trainings[0])
    expect(after.trainings[0].exercises[1].sets[1]).toEqual({
      reps: null,
      weightKg: null,
      durationSec: null,
      restSec: null,
      rpe: null,
    })
  })

  it('经济分块往返后时刻与票据照片都还在', () => {
    call('addFinance', {
      id: 'fi1',
      code: 'F000001',
      dateKey: '2026-11-01',
      time: '12:34:56',
      kind: 'expense',
      category: 'food',
      name: '午饭',
      amount: 25,
      photos: ['data:image/png;base64,CCCC'],
      note: '',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    })
    const before = call<{ finance: Array<Record<string, unknown>> }>('exportAllData')

    call('replaceSections', { finance: { entries: before.finance } })

    const after = call<{ finance: Array<Record<string, unknown>> }>('exportAllData')
    expect(after.finance[0].time).toBe('12:34:56')
    expect(after.finance[0].photos).toEqual(['data:image/png;base64,CCCC'])
  })

  it('日程分块往返后重复规则与完成记录都还在', () => {
    const item: ScheduleItem = {
      id: 'sc1',
      code: 'C000001',
      dateKey: '2026-11-02',
      endDate: '2026-12-31',
      time: '20:00',
      title: '练腿',
      note: '深蹲三组',
      repeat: 'weekly',
      weeklyDays: [1, 3, 5],
      remind: true,
      doneAt: null,
      doneDays: ['2026-11-02', '2026-11-04'],
      checkIns: [{ code: 'legacy', dateKey: '2026-11-02', note: '深蹲三组', photos: [image], recordedAt: 1_700_000_000_000 }],
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    }
    const revision = call<number>('saveSchedule', item)
    expect(revision).toBeGreaterThan(item.updatedAt)
    expect(call<number>('saveSchedule', { ...item, title: '练腿更新' }, revision)).toBeGreaterThan(revision)
    expect(() => call('saveSchedule', { ...item, title: '过期写入' }, revision)).toThrow('STALE_SCHEDULE')
    const yearlyItem: ScheduleItem = {
      ...item,
      id: 'sc2',
      code: 'C000002',
      dateKey: '2026-11-03',
      repeat: 'yearly',
      weeklyDays: [],
      yearlyDates: ['01-06', '01-01', '07-01'],
      doneAt: null,
      doneDays: [],
      checkIns: [],
    }
    call('saveSchedule', yearlyItem)
    const before = call<{ schedules: ScheduleItem[] }>('exportAllData')
    expect(before.schedules.find((schedule) => schedule.id === item.id)?.weeklyDays).toEqual([1, 3, 5])
    expect(before.schedules.find((schedule) => schedule.id === yearlyItem.id)?.yearlyDates).toEqual(['01-01', '01-06', '07-01'])
    expect(before.schedules.find((schedule) => schedule.id === item.id)?.endDate).toBe('2026-12-31')

    call('replaceSections', {
      diary: {
        entries: [],
        stamps: [],
        days: [],
        presets: [],
        schedules: before.schedules,
      },
    })

    const after = call<{ schedules: ScheduleItem[] }>('exportAllData')
    expect(after.schedules).toHaveLength(2)
    expect(after.schedules.find((schedule) => schedule.id === item.id)).toEqual(before.schedules.find((schedule) => schedule.id === item.id))
    expect(after.schedules.find((schedule) => schedule.id === yearlyItem.id)?.yearlyDates).toEqual(['01-01', '01-06', '07-01'])
    expect(after.schedules.find((schedule) => schedule.id === item.id)?.remind).toBe(true)
    expect(after.schedules.find((schedule) => schedule.id === item.id)?.doneDays).toEqual(['2026-11-02', '2026-11-04'])
    expect(after.schedules.find((schedule) => schedule.id === item.id)?.checkIns).toEqual(before.schedules.find((schedule) => schedule.id === item.id)?.checkIns)
    expect(after.schedules.find((schedule) => schedule.id === item.id)?.checkIns?.[0].code).toMatch(/^[0-9a-f]{7}$/)
  })

  it('训练软删除后进回收站，恢复与彻底删除都能用', () => {
    const training: HealthTraining = {
      id: 'tr2',
      code: 'T000002',
      dateKey: '2026-11-01',
      time: '07:00',
      kind: 'cardio',
      title: '',
      exercises: [],
      durationMin: 30,
      kcalBurned: null,
      feeling: null,
      note: '',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      deletedAt: null,
    }
    const before = call<HealthTraining>('saveHealthTraining', training)
    const saved = call<HealthTraining>('saveHealthTraining', { ...training, note: 'newer' }, before.updatedAt)
    expect(saved.updatedAt).toBeGreaterThan(before.updatedAt)
    expect(() => call('saveHealthTraining', training, before.updatedAt)).toThrow('STALE_TRAINING')
    expect(call<HealthTraining[]>('trainingOfDay', training.dateKey)[0]).toMatchObject({ note: 'newer', updatedAt: saved.updatedAt })
    call('removeHealthTraining', 'tr2')
    expect(() => call('saveHealthTraining', training, saved.updatedAt)).toThrow('STALE_TRAINING')
    expect(call<HealthTraining[]>('trainingOfDay', '2026-11-01')).toHaveLength(0)
    expect(call<HealthTraining[]>('trashedHealthTrainings')).toHaveLength(1)

    call('restoreHealthTraining', 'tr2')
    expect(call<HealthTraining[]>('trainingOfDay', '2026-11-01')).toHaveLength(1)

    call('purgeHealthTraining', 'tr2')
    expect(call<{ trainings: HealthTraining[] }>('exportAllData').trainings).toHaveLength(0)
  })
})

/**
 * 「数据概览」与「清空数据」都读这一层，界面上漏一张表就是用户以为导出了、其实没导。
 * 日程 0.9 才加、训练 0.10 才加，两边最容易慢半拍的就是这两块。
 */
describe('桌面端数据概览与一键清空', () => {
  const T = 1_700_000_000_000

  /** 每张表各一条在用的记录，档案里两次称重 */
  function seedOneEach() {
    call('insertEntry', entry)
    call('insertStamp', stamp)
    call('setWeather', '2026-10-30', '晴')
    call('saveDiaryPreset', {
      id: 'p1',
      code: 'P000001',
      kind: 'person',
      name: '小陈',
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
    call('saveSchedule', {
      id: 'sc1',
      code: 'C000001',
      dateKey: '2026-11-02',
      endDate: null,
      time: '20:00',
      title: '练腿',
      note: '',
      repeat: 'daily',
      weeklyDays: [],
      remind: false,
      doneAt: null,
      doneDays: [],
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
    call('saveHealthProfile', {
      id: 'me',
      sex: null,
      age: null,
      heightCm: null,
      weightKg: 60,
      weightAt: T,
      activity: null,
      tdee: null,
      targetKcal: null,
      proteinTarget: null,
      plan: '',
      note: '',
      weighDay: null,
      weighTime: '07:00',
      weighIns: [
        { dateKey: '2026-11-01', weightKg: 60, createdAt: T },
        { dateKey: '2026-11-02', weightKg: 59.5, createdAt: T },
      ],
      idealBedtime: '23:00',
      idealWakeTime: '07:00',
      createdAt: T,
      updatedAt: T,
    })
    call('saveHealthFood', {
      id: 'fd1',
      code: 'D000001',
      name: '鸡腿',
      kcal: 181,
      protein: 20,
      carbs: 0,
      fat: 11,
      servingName: null,
      servingGrams: null,
      photo: null,
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
    call('saveHealthMeal', {
      id: 'm1',
      name: '黄焖鸡套餐',
      items: [{ foodId: 'fd1', grams: 120 }],
      photo: null,
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
    call('insertIntake', {
      id: 'i1',
      code: 'I000001',
      dateKey: '2026-10-30',
      time: '12:30',
      foodId: 'fd1',
      name: '鸡腿',
      grams: 120,
      kcal: 181,
      protein: 20,
      carbs: 0,
      fat: 11,
      source: 'library',
      mealId: null,
      components: null,
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
    call('saveHealthSleep', {
      id: 'sl1',
      code: 'L000001',
      dateKey: '2026-10-30',
      bedtime: '23:10',
      wakeTime: '07:05',
      quality: 4,
      wakeEvents: [],
      naps: [],
      wakeCount: null,
      wakeMinutes: null,
      note: '',
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
    call('saveHealthTraining', {
      id: 'tr1',
      code: 'R000001',
      dateKey: '2026-10-30',
      time: '19:30',
      kind: 'strength',
      title: '推日',
      exercises: [],
      durationMin: 45,
      feeling: 4,
      note: '',
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
    call('addFinance', {
      id: 'fi1',
      code: 'F000001',
      dateKey: '2026-10-30',
      time: '12:34:56',
      kind: 'expense',
      category: 'food',
      name: '午饭',
      amount: 25,
      photo: null,
      note: '',
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
    })
  }

  it('概览把每张表都数到，一条不漏', () => {
    seedOneEach()
    expect(call('totals')).toEqual({
      entries: 1,
      stamps: 1,
      days: 1,
      presets: 1,
      schedules: 1,
      foods: 1,
      meals: 1,
      intakes: 1,
      sleeps: 1,
      measurements: 0,
      trainings: 1,
      weights: 2,
      finance: 1,
    })
  })

  it('总数徽章：天气按天存，不算一条记录', () => {
    seedOneEach()
    expect(countRecords(call<TableTotals>('totals'))).toBe(12)
    call('removeEntry', 'e1')
    expect(countRecords(call<TableTotals>('totals'))).toBe(11)
  })

  it('回收站里的记录不算进概览', () => {
    seedOneEach()
    call('removeEntry', 'e1')
    call('removeSchedule', 'sc1')
    call('removeHealthTraining', 'tr1')
    const counts = call<Record<string, number>>('totals')
    expect(counts.entries).toBe(0)
    expect(counts.schedules).toBe(0)
    expect(counts.trainings).toBe(0)
    // 天气挂在日期上，没有回收站概念
    expect(counts.days).toBe(1)
    // 导出仍然带上回收站里的，否则恢复备份就找不回来
    expect(call<{ schedules: ScheduleItem[] }>('exportAllData').schedules).toHaveLength(1)
  })

  it('一键清空日记块连日程一起清掉', () => {
    seedOneEach()
    call('clearDiaryData')
    const after = call<{
      entries: unknown[]
      stamps: unknown[]
      days: unknown[]
      presets: unknown[]
      schedules: ScheduleItem[]
    }>('exportAllData')
    expect(after.entries).toHaveLength(0)
    expect(after.stamps).toHaveLength(0)
    expect(after.days).toHaveLength(0)
    expect(after.presets).toHaveLength(0)
    expect(after.schedules).toHaveLength(0)
    // 其它块一个字都不动
    const counts = call<Record<string, number>>('totals')
    expect(counts.finance).toBe(1)
    expect(counts.trainings).toBe(1)
  })

  it('安全清空日记块把日程也送进回收站', () => {
    seedOneEach()
    call('trashDiaryData')
    const counts = call<Record<string, number>>('totals')
    expect(counts.entries).toBe(0)
    expect(counts.schedules).toBe(0)
    const after = call<{ schedules: ScheduleItem[]; entries: DiaryEntry[] }>('exportAllData')
    expect(after.schedules).toHaveLength(1)
    expect(after.schedules[0].deletedAt).not.toBeNull()
    expect(after.entries).toHaveLength(1)
  })

  it('替换导入只勾日记块时，健康与经济原样留着', () => {
    seedOneEach()
    call('replaceSections', {
      diary: { entries: [], stamps: [], days: [], presets: [], schedules: [] },
    })
    const counts = call<Record<string, number>>('totals')
    expect(counts.entries).toBe(0)
    expect(counts.schedules).toBe(0)
    expect(counts.finance).toBe(1)
    expect(counts.sleeps).toBe(1)
  })

  it('单独替换日程或训练块时，其它相关数据保持不变', () => {
    seedOneEach()
    call('replaceSections', { schedule: { items: [] } })
    let after = call<{ entries: DiaryEntry[]; schedules: ScheduleItem[] }>('exportAllData')
    expect(after.entries).toHaveLength(1)
    expect(after.schedules).toHaveLength(0)

    call('replaceSections', { training: { entries: [] } })
    after = call<{ entries: DiaryEntry[]; schedules: ScheduleItem[] }>('exportAllData')
    const health = call<{ foods: unknown[]; trainings: HealthTraining[] }>('exportAllData')
    expect(after.entries).toHaveLength(1)
    expect(health.foods).toHaveLength(1)
    expect(health.trainings).toHaveLength(0)
  })
})
