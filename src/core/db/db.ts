import Dexie from 'dexie'
import type { DBCore, DBCoreMutateRequest, EntityTable, Middleware } from 'dexie'
import { newCode } from '@/core/utils/id'
import { migrateScheduleCheckIns } from './migrateScheduleCheckIns'
import type {
  DiaryDay,
  DiaryEntry,
  DiaryPreset,
  DiaryStamp,
  FinanceEntry,
  HealthFood,
  HealthIntake,
  HealthMeasurement,
  HealthMeal,
  HealthProfile,
  HealthSleep,
  HealthTraining,
  ScheduleItem,
} from './schema'
import type { CloudOutboxMarker } from './cloudOutbox'
import { createCloudOutboxMarker, type CloudOutboxEntityType } from './cloudOutbox'

export const db = new Dexie('starburst') as Dexie & {
  diaryEntries: EntityTable<DiaryEntry, 'id'>
  diaryDays: EntityTable<DiaryDay, 'dateKey'>
  diaryStamps: EntityTable<DiaryStamp, 'id'>
  diaryPresets: EntityTable<DiaryPreset, 'id'>
  healthProfile: EntityTable<HealthProfile, 'id'>
  healthFoods: EntityTable<HealthFood, 'id'>
  healthIntakes: EntityTable<HealthIntake, 'id'>
  healthMeals: EntityTable<HealthMeal, 'id'>
  healthSleeps: EntityTable<HealthSleep, 'id'>
  healthTrainings: EntityTable<HealthTraining, 'id'>
  healthMeasurements: EntityTable<HealthMeasurement, 'dateKey'>
  financeEntries: EntityTable<FinanceEntry, 'id'>
  schedules: EntityTable<ScheduleItem, 'id'>
  cloudOutbox: EntityTable<CloudOutboxMarker, 'key'>
  cloudSyncState: EntityTable<{ key: string; value: string; updatedAt: number }, 'key'>
}

db.version(1).stores({
  diaryEntries: 'id, code, dateKey, createdAt, deletedAt',
  diaryDays: 'dateKey, updatedAt',
})

// 随记：一天多笔，按 time 升序取用
db.version(2).stores({
  diaryStamps: 'id, dateKey, time, createdAt, deletedAt',
})

// 健康：档案单行，食物库与摄入都按名称/日期查
db.version(3).stores({
  healthProfile: 'id',
  healthFoods: 'id, name, deletedAt',
  healthIntakes: 'id, dateKey, createdAt, deletedAt',
})

// 套餐：整体食物的组合，按名称查，同样软删除
db.version(4).stores({
  healthMeals: 'id, name, deletedAt',
})

// 经济：占位表，先让分块备份有东西可带
db.version(5).stores({
  financeEntries: 'id, dateKey, deletedAt',
})

// 食物和摄入也带 7 位短编号：这里只给旧记录补齐，表结构不变
db.version(6)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('healthFoods')
      .toCollection()
      .modify((food: HealthFood) => {
        if (!food.code) food.code = newCode()
      })
      .then(() =>
        tx
          .table('healthIntakes')
          .toCollection()
          .modify((intake: HealthIntake) => {
            if (!intake.code) intake.code = newCode()
          }),
      )
      .then(() => undefined),
  )

// 日记预设库：常用人物 / 常用地名，按分类和名称查，同样软删除
db.version(7).stores({
  diaryPresets: 'id, code, kind, name, deletedAt',
})

// 随记也带 7 位短编号：表结构不变，只给旧记录补齐
db.version(8)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('diaryStamps')
      .toCollection()
      .modify((stamp: DiaryStamp) => {
        if (!stamp.code) stamp.code = newCode()
      })
      .then(() => undefined),
  )

// 睡眠：一夜一行，按起床那天查
db.version(9).stores({
  healthSleeps: 'id, dateKey, deletedAt',
})

// 日记与随记可以带图：表结构不变（图片是记录里的一个字段），只给老记录补上空数组
db.version(10)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('diaryEntries')
      .toCollection()
      .modify((entry: DiaryEntry) => {
        if (!Array.isArray(entry.images)) entry.images = []
      })
      .then(() =>
        tx
          .table('diaryStamps')
          .toCollection()
          .modify((stamp: DiaryStamp) => {
            if (!Array.isArray(stamp.images)) stamp.images = []
          }),
      )
      .then(() => undefined),
  )

// 睡眠补夜醒次数与累计分钟：表结构不变，只给老记录补 null
db.version(11)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('healthSleeps')
      .toCollection()
      .modify((sleep: HealthSleep) => {
        if (typeof sleep.wakeCount !== 'number') sleep.wakeCount = null
        if (typeof sleep.wakeMinutes !== 'number') sleep.wakeMinutes = null
      })
      .then(() => undefined),
  )

// 夜醒改成逐条记时间：表结构不变，老记录补空数组，次数/分钟继续按旧字段展示
db.version(12)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('healthSleeps')
      .toCollection()
      .modify((sleep: HealthSleep) => {
        if (!Array.isArray(sleep.wakeEvents)) sleep.wakeEvents = []
      })
      .then(() => undefined),
  )

// 经济：占位表补上短编号、收支方向与分类，老数据按支出读取
db.version(13)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('financeEntries')
      .toCollection()
      .modify((entry: FinanceEntry) => {
        if (!entry.code) entry.code = newCode()
        if (entry.kind !== 'income' && entry.kind !== 'expense') entry.kind = 'expense'
        if (typeof entry.category !== 'string') entry.category = ''
        entry.amount = Math.abs(entry.amount)
      })
      .then(() => undefined),
  )

// 睡眠补白日小憩：表结构不变，老记录补空数组
db.version(14)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('healthSleeps')
      .toCollection()
      .modify((sleep: HealthSleep) => {
        if (!Array.isArray(sleep.naps)) sleep.naps = []
      })
      .then(() => undefined),
  )

// 训练：一天可以多次，按天查，回收站靠 deletedAt
db.version(15).stores({
  healthTrainings: 'id, dateKey, deletedAt',
})

// 经济补时刻与票据缩略图：表结构不变，老记录按创建时间补上 HH:MM:SS
db.version(16)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('financeEntries')
      .toCollection()
      .modify((entry: FinanceEntry & { photo?: string | null }) => {
        if (typeof entry.time !== 'string' || entry.time === '') {
          const at = new Date(entry.createdAt ?? Date.now())
          const pad = (value: number) => String(value).padStart(2, '0')
          entry.time = `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`
        }
        if (typeof entry.photo !== 'string') entry.photo = null
      })
      .then(() => undefined),
  )

// 日记与随记加标签：表结构不变（标签是记录里的一个字段），只给老记录补空数组
db.version(17)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('diaryEntries')
      .toCollection()
      .modify((entry: DiaryEntry) => {
        if (!Array.isArray(entry.tags)) entry.tags = []
      })
      .then(() =>
        tx
          .table('diaryStamps')
          .toCollection()
          .modify((stamp: DiaryStamp) => {
            if (!Array.isArray(stamp.tags)) stamp.tags = []
          }),
      )
      .then(() => undefined),
  )

// 日程 / 定期任务：一天可能有多条，按日期查；回收站靠 deletedAt
db.version(18).stores({
  schedules: 'id, dateKey, deletedAt',
})

// 食物库支持多标签：旧食物先补空数组，标签作为记录字段不建索引。
db.version(19)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('healthFoods')
      .toCollection()
      .modify((food: HealthFood) => {
        if (!Array.isArray(food.tags)) food.tags = []
      })
      .then(() => undefined),
  )

// 身体测量：每个日期最多一条，当前只记录腰围。
db.version(20).stores({
  healthMeasurements: 'dateKey, deletedAt',
})

// 收票据图与打卡照片支持多张：旧的单张 photo 折成一张的 photos 数组，表结构不变
db.version(21)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('financeEntries')
      .toCollection()
      .modify((entry: FinanceEntry & { photo?: string | null }) => {
        if (!Array.isArray(entry.photos)) {
          entry.photos = typeof entry.photo === 'string' && entry.photo !== '' ? [entry.photo] : []
        }
        delete entry.photo
      })
      .then(() =>
        tx
          .table('schedules')
          .toCollection()
          .modify((item: ScheduleItem) => {
            if (!Array.isArray(item.checkIns)) return
            item.checkIns = migrateScheduleCheckIns(item.checkIns)
          }),
      )
      .then(() => undefined),
  )

// Cloud sync bookkeeping is local-only and never included in user backup payloads.
db.version(22).stores({
  cloudOutbox: 'key, changedAt, entityType, entityId',
})

db.version(23).stores({
  cloudSyncState: 'key, updatedAt',
})

// 睡眠补分期时间轴：旧记录补空数组，原有分期汇总不变
db.version(24)
  .stores({})
  .upgrade((tx) =>
    tx
      .table('healthSleeps')
      .toCollection()
      .modify((sleep: HealthSleep) => {
        if (!Array.isArray(sleep.stageEvents)) sleep.stageEvents = []
      })
      .then(() => undefined),
  )

const CLOUD_TRACKED_TABLES: Array<{
  table: string
  entityType: CloudOutboxEntityType
  keyField: string
}> = [
  { table: 'diaryEntries', entityType: 'diaryEntry', keyField: 'id' },
  { table: 'diaryDays', entityType: 'diaryDay', keyField: 'dateKey' },
  { table: 'diaryStamps', entityType: 'diaryStamp', keyField: 'id' },
  { table: 'diaryPresets', entityType: 'diaryPreset', keyField: 'id' },
  { table: 'healthProfile', entityType: 'healthProfile', keyField: 'id' },
  { table: 'healthFoods', entityType: 'healthFood', keyField: 'id' },
  { table: 'healthIntakes', entityType: 'healthIntake', keyField: 'id' },
  { table: 'healthMeals', entityType: 'healthMeal', keyField: 'id' },
  { table: 'healthSleeps', entityType: 'healthSleep', keyField: 'id' },
  { table: 'healthTrainings', entityType: 'healthTraining', keyField: 'id' },
  { table: 'healthMeasurements', entityType: 'healthMeasurement', keyField: 'dateKey' },
  { table: 'financeEntries', entityType: 'financeEntry', keyField: 'id' },
  { table: 'schedules', entityType: 'schedule', keyField: 'id' },
]

db.use({
  stack: 'dbcore',
  name: 'cloud-outbox-transaction-scope',
  create(downlevelDatabase) {
    return {
      ...downlevelDatabase,
      transaction(stores, mode, options) {
        const tracksUserData = stores.some((name) => CLOUD_TRACKED_TABLES.some((item) => item.table === name))
        if (mode !== 'readwrite' || !tracksUserData || stores.includes('cloudOutbox')) {
          return downlevelDatabase.transaction(stores, mode, options)
        }
        return downlevelDatabase.transaction([...stores, 'cloudOutbox'], mode, options)
      },
      table(name) {
        const table = downlevelDatabase.table(name)
        const tracked = CLOUD_TRACKED_TABLES.find((item) => item.table === name)
        if (!tracked) return table

        return {
          ...table,
          async mutate(request: DBCoreMutateRequest) {
            let keys: unknown[]
            let operation: 'upsert' | 'delete' = 'upsert'
            if (request.type === 'delete') {
              keys = request.keys
              operation = 'delete'
            } else if (request.type === 'deleteRange') {
              const rows = await table.query({
                trans: request.trans,
                values: true,
                query: { index: table.schema.primaryKey, range: request.range },
              })
              keys = rows.result.map((row) => table.schema.primaryKey.extractKey?.(row))
              operation = 'delete'
            } else if (request.type === 'put' && request.updates?.keys) {
              keys = request.updates.keys
            } else {
              const explicitKeys = request.keys ?? []
              keys = request.values.map((value, index) =>
                explicitKeys[index] ?? table.schema.primaryKey.extractKey?.(value),
              )
            }

            const response = await table.mutate(request)
            const failed = new Set(Object.keys(response.failures ?? {}).map(Number))
            const markers = [...new Set(keys
              .filter((key, index) => key !== undefined && !failed.has(index))
              .map((key) => String(key)))].map((entityId) =>
              createCloudOutboxMarker(tracked.entityType, entityId, Date.now(), operation),
            )
            if (markers.length > 0) {
              await downlevelDatabase.table('cloudOutbox').mutate({
                type: 'put',
                trans: request.trans,
                values: markers,
              })
            }
            return response
          },
        }
      },
    }
  },
} satisfies Middleware<DBCore>)
