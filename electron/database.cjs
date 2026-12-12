// 桌面端的本地数据库：SQLite（Electron 44 内置 Node 24 的 node:sqlite）。
//
// 为什么不在渲染进程里直连：文件系统访问、原生模块、锁都归主进程管；
// 渲染进程只通过 IPC 调用这里白名单里的方法，拿到的仍然是普通的 JSON 对象。
const { DatabaseSync } = require('node:sqlite')
const fs = require('node:fs')
const path = require('node:path')

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS diaryEntries (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    dateKey TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    images TEXT NOT NULL DEFAULT '[]',
    tags TEXT NOT NULL DEFAULT '[]',
    deletedAt INTEGER
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_code ON diaryEntries(code);
  CREATE INDEX IF NOT EXISTS idx_entries_day ON diaryEntries(dateKey, createdAt);
  CREATE INDEX IF NOT EXISTS idx_entries_trash ON diaryEntries(deletedAt);

  CREATE TABLE IF NOT EXISTS cloudOutbox (
    key TEXT PRIMARY KEY,
    entityType TEXT NOT NULL,
    entityId TEXT NOT NULL,
    changeId TEXT NOT NULL,
    changedAt INTEGER NOT NULL,
    operation TEXT NOT NULL DEFAULT 'upsert'
  );
  CREATE INDEX IF NOT EXISTS idx_cloud_outbox_type_time ON cloudOutbox(entityType, changedAt);

  CREATE TABLE IF NOT EXISTS cloudSyncState (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updatedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS diaryDays (
    dateKey TEXT PRIMARY KEY,
    weather TEXT,
    updatedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS diaryStamps (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL DEFAULT '',
    dateKey TEXT NOT NULL,
    time TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    images TEXT NOT NULL DEFAULT '[]',
    tags TEXT NOT NULL DEFAULT '[]',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_stamps_day ON diaryStamps(dateKey, time);
  CREATE INDEX IF NOT EXISTS idx_stamps_trash ON diaryStamps(deletedAt);

  -- 预设库：常用人物 / 常用地名，编辑日记时一键插入
  CREATE TABLE IF NOT EXISTS diaryPresets (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_presets_code ON diaryPresets(code);
  CREATE INDEX IF NOT EXISTS idx_presets_kind ON diaryPresets(kind, name);
  CREATE INDEX IF NOT EXISTS idx_presets_trash ON diaryPresets(deletedAt);

  -- 健康：身体档案只有一行（id = 'me'）
  CREATE TABLE IF NOT EXISTS healthProfile (
    id TEXT PRIMARY KEY,
    sex TEXT,
    age REAL,
    heightCm REAL,
    weightKg REAL,
    weightAt INTEGER,
    activity TEXT,
    tdee REAL,
    targetKcal REAL,
    proteinTarget REAL,
    plan TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    weighDay INTEGER,
    weighTime TEXT NOT NULL DEFAULT '07:00',
    weighIns TEXT NOT NULL DEFAULT '[]',
    goals TEXT NOT NULL DEFAULT '[]',
    trainingPlan TEXT,
    idealBedtime TEXT NOT NULL DEFAULT '23:00',
    idealWakeTime TEXT NOT NULL DEFAULT '07:00',
    updatedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS healthFoods (
    id TEXT PRIMARY KEY,
    code TEXT,
    name TEXT NOT NULL,
    kcal REAL NOT NULL DEFAULT 0,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    servingName TEXT,
    servingGrams REAL,
    photo TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_foods_name ON healthFoods(name);
  CREATE INDEX IF NOT EXISTS idx_foods_trash ON healthFoods(deletedAt);

  CREATE TABLE IF NOT EXISTS healthIntakes (
    id TEXT PRIMARY KEY,
    code TEXT,
    dateKey TEXT NOT NULL,
    time TEXT NOT NULL,
    foodId TEXT,
    name TEXT NOT NULL,
    grams REAL NOT NULL DEFAULT 0,
    kcal REAL NOT NULL DEFAULT 0,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual',
    mealId TEXT,
    components TEXT,
    tdeeSnapshot REAL,
    targetKcalSnapshot REAL,
    proteinTargetSnapshot REAL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_intakes_day ON healthIntakes(dateKey, time);
  CREATE INDEX IF NOT EXISTS idx_intakes_trash ON healthIntakes(deletedAt);

  -- 套餐：整体食物的组合，items 是 [{ foodId, grams }] 的 JSON
  CREATE TABLE IF NOT EXISTS healthMeals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    items TEXT NOT NULL DEFAULT '[]',
    photo TEXT,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_meals_name ON healthMeals(name);
  CREATE INDEX IF NOT EXISTS idx_meals_trash ON healthMeals(deletedAt);

  -- 睡眠：一夜一行，dateKey 是起床那天
  CREATE TABLE IF NOT EXISTS healthSleeps (
    id TEXT PRIMARY KEY,
    code TEXT,
    dateKey TEXT NOT NULL,
    bedtime TEXT NOT NULL,
    wakeTime TEXT NOT NULL,
    quality INTEGER,
    deepMinutes INTEGER,
    lightMinutes INTEGER,
    remMinutes INTEGER,
    wakeEvents TEXT NOT NULL DEFAULT '[]',
    stageEvents TEXT NOT NULL DEFAULT '[]',
    naps TEXT NOT NULL DEFAULT '[]',
    wakeCount INTEGER,
    wakeMinutes INTEGER,
    note TEXT NOT NULL DEFAULT '',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_sleeps_day ON healthSleeps(dateKey);
  CREATE INDEX IF NOT EXISTS idx_sleeps_trash ON healthSleeps(deletedAt);

  -- 身体测量：日期为主键，每天记录一条；未测项目为 NULL。
  CREATE TABLE IF NOT EXISTS healthMeasurements (
    dateKey TEXT PRIMARY KEY,
    waistCm REAL,
    abdomenCm REAL,
    chestCm REAL,
    upperArmCm REAL,
    thighCm REAL,
    calfCm REAL,
    neckCm REAL,
    bodyFatPct REAL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_measurements_trash ON healthMeasurements(deletedAt);

  -- 训练：一条记录一个完整文档，动作与组都以 JSON 存在 exercises 里
  CREATE TABLE IF NOT EXISTS healthTrainings (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL DEFAULT '',
    dateKey TEXT NOT NULL,
    time TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    exercises TEXT NOT NULL DEFAULT '[]',
    durationMin INTEGER,
    kcalBurned REAL,
    feeling INTEGER,
    note TEXT NOT NULL DEFAULT '',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_trainings_day ON healthTrainings(dateKey);
  CREATE INDEX IF NOT EXISTS idx_trainings_trash ON healthTrainings(deletedAt);

  -- 经济：一行一笔收支，金额统一存正数，方向看 kind
  CREATE TABLE IF NOT EXISTS financeEntries (
    id TEXT PRIMARY KEY,
    code TEXT,
    dateKey TEXT NOT NULL,
    time TEXT NOT NULL DEFAULT '00:00:00',
    kind TEXT NOT NULL DEFAULT 'expense',
    category TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    photo TEXT,
    note TEXT NOT NULL DEFAULT '',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_finance_day ON financeEntries(dateKey);
  CREATE INDEX IF NOT EXISTS idx_finance_trash ON financeEntries(deletedAt);

  -- 日程 / 定期任务：重复日期、完成日期与逐日打卡记录都以 JSON 存
  CREATE TABLE IF NOT EXISTS schedules (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL DEFAULT '',
    dateKey TEXT NOT NULL,
    endDate TEXT,
    time TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    repeat TEXT NOT NULL DEFAULT 'none',
    weeklyDays TEXT NOT NULL DEFAULT '[]',
    monthlyDays TEXT NOT NULL DEFAULT '[]',
    yearlyDates TEXT NOT NULL DEFAULT '[]',
    remind INTEGER NOT NULL DEFAULT 0,
    doneAt INTEGER,
    doneDays TEXT NOT NULL DEFAULT '[]',
    checkIns TEXT NOT NULL DEFAULT '[]',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    deletedAt INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_schedules_day ON schedules(dateKey);
  CREATE INDEX IF NOT EXISTS idx_schedules_trash ON schedules(deletedAt);
`

/**
 * images 在库里是一个 JSON 文本：读出来还原成数组，坏了就当空数组。
 * 图片本身是 dataURL，跟记录一起进备份，所以不另开表。
 */
function parseImages(value) {
  if (typeof value !== 'string' || value === '') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function imagesText(images) {
  return JSON.stringify(Array.isArray(images) ? images : [])
}

/** 标签在库里同样是 JSON 文本；读坏了当空数组，不让一条脏数据拖垮整行 */
function parseTags(value) {
  if (typeof value !== 'string' || value === '') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? cleanTags(parsed) : []
  } catch {
    return []
  }
}

/** 和渲染进程 cleanTags.ts 保持同一套规则：去空白、去重、截断 */
function cleanTags(values) {
  const seen = new Set()
  const tags = []
  for (const raw of Array.isArray(values) ? values : []) {
    if (typeof raw !== 'string') continue
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, 20)
    if (name === '' || seen.has(name)) continue
    seen.add(name)
    tags.push(name)
    if (tags.length >= 12) break
  }
  return tags
}

/** 汇总标签：按出现次数倒序，同次数按名称排；只给搜索页的筛选条用 */
function collectTags(lists) {
  const counts = new Map()
  for (const tags of lists) {
    for (const tag of tags) counts.set(tag, (counts.get(tag) || 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
    .map(([tag]) => tag)
}

/** 同一份行数据在 IPC 里保持普通对象：主键字段名原样，deletedAt 统一成 null */
function entryRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code,
    dateKey: row.dateKey,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    content: row.content,
    images: parseImages(row.images),
    tags: parseTags(row.tags),
    deletedAt: row.deletedAt ?? null,
  }
}

/** Diary list row without base64 image payloads. */
function entryBriefRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code,
    dateKey: row.dateKey,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    content: row.content,
    tags: parseTags(row.tags),
    deletedAt: row.deletedAt ?? null,
    imageCount: Number(row.imageCount ?? 0),
  }
}

function dayRow(row) {
  if (!row) return undefined
  return {
    dateKey: row.dateKey,
    weather: row.weather ?? null,
    updatedAt: row.updatedAt,
  }
}

function stampRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    dateKey: row.dateKey,
    time: row.time,
    content: row.content,
    images: parseImages(row.images),
    tags: parseTags(row.tags),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

/** Stamp list row without base64 image payloads. */
function stampBriefRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    dateKey: row.dateKey,
    time: row.time,
    content: row.content,
    tags: parseTags(row.tags),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
    imageCount: Number(row.imageCount ?? 0),
  }
}

/** 批量 IN 查询的占位符；空数组由调用方提前挡掉，SQLite 不接受 IN () */
function marks(count) {
  return Array.from({ length: count }, () => '?').join(',')
}

/** 预设库行：kind 只认 person / place，坏数据归到 person */
function presetRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    kind: row.kind === 'place' ? 'place' : 'person',
    name: row.name,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

/** IPC 里只接受 number / null，undefined 和 NaN 都不能进 SQLite */
function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function profileRow(row) {
  if (!row) return undefined
  return {
    id: 'me',
    sex: row.sex ?? null,
    age: num(row.age),
    heightCm: num(row.heightCm),
    weightKg: num(row.weightKg),
    weightAt: num(row.weightAt),
    activity: row.activity ?? null,
    tdee: num(row.tdee),
    targetKcal: num(row.targetKcal),
    proteinTarget: num(row.proteinTarget),
    plan: row.plan ?? '',
    note: row.note ?? '',
    weighDay: num(row.weighDay),
    weighTime: row.weighTime ?? '07:00',
    idealBedtime: row.idealBedtime ?? '23:00',
    idealWakeTime: row.idealWakeTime ?? '07:00',
    weighIns: weighInsFromDb(row.weighIns),
    goals: goalsFromDb(row.goals),
    trainingPlan: trainingPlanFromDb(row.trainingPlan),
    updatedAt: row.updatedAt,
  }
}

/** 称重历史以 JSON 文本存：坏数据当空数组，字段不对的条目剔掉 */
function weighInsFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (item) =>
          item &&
          typeof item.dateKey === 'string' &&
          Number.isFinite(Number(item.weightKg)),
      )
      .map((item) => ({
        dateKey: item.dateKey,
        weightKg: Number(item.weightKg),
        createdAt: num(item.createdAt) ?? 0,
      }))
      .slice(0, 120)
  } catch {
    return []
  }
}

function goalsFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    return Array.isArray(list) ? list.slice(0, 40) : []
  } catch {
    return []
  }
}

function trainingPlanFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return undefined
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined
  } catch {
    return undefined
  }
}

function foodRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    name: row.name,
    kcal: num(row.kcal) ?? 0,
    protein: num(row.protein) ?? 0,
    carbs: num(row.carbs) ?? 0,
    fat: num(row.fat) ?? 0,
    servingName: row.servingName ?? null,
    servingGrams: num(row.servingGrams),
    photo: row.photo ?? null,
    tags: Array.isArray(row.tags) ? cleanTags(row.tags) : parseTags(row.tags),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

function foodBriefRow(row) {
  if (!row) return undefined
  const food = foodRow({ ...row, photo: null })
  delete food.photo
  return { ...food, hasPhoto: Boolean(row.hasPhoto) }
}

function intakeRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    dateKey: row.dateKey,
    time: row.time,
    foodId: row.foodId ?? null,
    name: row.name,
    grams: num(row.grams) ?? 0,
    kcal: num(row.kcal) ?? 0,
    protein: num(row.protein) ?? 0,
    carbs: num(row.carbs) ?? 0,
    fat: num(row.fat) ?? 0,
    source: row.source ?? 'manual',
    mealId: row.mealId ?? null,
    components: componentsFromDb(row.components),
    tdeeSnapshot: num(row.tdeeSnapshot),
    targetKcalSnapshot: num(row.targetKcalSnapshot),
    proteinTargetSnapshot: num(row.proteinTargetSnapshot),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

function sleepRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    dateKey: row.dateKey,
    bedtime: row.bedtime,
    wakeTime: row.wakeTime,
    quality: num(row.quality),
    deepMinutes: num(row.deepMinutes),
    lightMinutes: num(row.lightMinutes),
    remMinutes: num(row.remMinutes),
    wakeEvents: wakeEventsFromDb(row.wakeEvents),
    stageEvents: stageEventsFromDb(row.stageEvents),
    naps: napsFromDb(row.naps),
    wakeCount: num(row.wakeCount),
    wakeMinutes: num(row.wakeMinutes),
    note: row.note ?? '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

function measurementRow(row) {
  if (!row) return undefined
  return {
    dateKey: row.dateKey,
    waistCm: num(row.waistCm),
    abdomenCm: num(row.abdomenCm),
    chestCm: num(row.chestCm),
    upperArmCm: num(row.upperArmCm),
    thighCm: num(row.thighCm),
    calfCm: num(row.calfCm),
    neckCm: num(row.neckCm),
    bodyFatPct: num(row.bodyFatPct),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

/** 夜醒事件：只认 { time: 'HH:MM', minutes: 非负整数 }，坏条目直接剔除 */
function wakeEventsFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (item) =>
          item &&
          typeof item.time === 'string' &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time) &&
          typeof item.minutes === 'number' &&
          Number.isFinite(item.minutes) &&
          item.minutes >= 0 &&
          item.minutes <= 1440,
      )
      .map((item) => ({
        time: item.time,
        minutes: Math.floor(item.minutes),
        ...(item.estimated === true ? { estimated: true } : {}),
      }))
  } catch {
    return []
  }
}

/** 白日小憩：只认 { start: 'HH:MM', end: 'HH:MM' }，坏条目直接剔除 */
function napsFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (item) =>
          item &&
          typeof item.start === 'string' &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(item.start) &&
          typeof item.end === 'string' &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(item.end) &&
          item.end > item.start,
      )
      .slice(0, 10)
      .map((item) => ({ start: item.start, end: item.end }))
  } catch {
    return []
  }
}

/** 分期时间轴：只认合法 HH:MM 与 awake / deep / light / rem，坏段单独丢弃 */
function stageEventsFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (item) =>
          item &&
          typeof item.start === 'string' &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(item.start) &&
          typeof item.end === 'string' &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(item.end) &&
          item.end !== item.start &&
          ['awake', 'deep', 'light', 'rem'].includes(item.stage),
      )
      .slice(0, 120)
      .map((item) => ({
        start: item.start,
        end: item.end,
        stage: item.stage,
        ...(item.estimated === true ? { estimated: true } : {}),
      }))
  } catch {
    return []
  }
}

/** 训练行：exercises 是 JSON 文本，读出来还原成数组，坏了当空 */
function exercisesFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list
      .filter((item) => item && typeof item.name === 'string' && item.name.trim() !== '')
      .map((item) => ({
        id: typeof item.id === 'string' && item.id !== '' ? item.id : '',
        name: item.name,
        kind: typeof item.kind === 'string' ? item.kind : 'other',
        muscle: typeof item.muscle === 'string' ? item.muscle : 'other',
        sets: Array.isArray(item.sets)
          ? item.sets.map((set) => {
              const mode = set?.loadMode
              return {
                ...(mode === 'weighted' || mode === 'assisted' || mode === 'bodyweight' ? { loadMode: mode } : {}),
                reps: num(set?.reps),
                weightKg: num(set?.weightKg),
                durationSec: num(set?.durationSec),
                restSec: num(set?.restSec),
                rpe: num(set?.rpe),
              }
            })
          : [],
        durationMin: num(item.durationMin),
        distanceKm: num(item.distanceKm),
        note: typeof item.note === 'string' ? item.note : '',
      }))
  } catch {
    return []
  }
}

function trainingRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    dateKey: row.dateKey,
    time: row.time ?? '',
    kind: row.kind ?? 'other',
    title: row.title ?? '',
    exercises: exercisesFromDb(row.exercises),
    durationMin: num(row.durationMin),
    kcalBurned: num(row.kcalBurned),
    feeling: num(row.feeling),
    note: row.note ?? '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

/** 套餐的组合项：只认 { foodId: string, grams: number }，坏数据当空 */
function mealItemsFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list
      .filter((item) => item && typeof item.foodId === 'string' && Number.isFinite(Number(item.grams)))
      .map((item) => ({ foodId: item.foodId, grams: Number(item.grams) }))
  } catch {
    return []
  }
}

/** 摄入的成分快照：没有就返回 null，页面据此判断要不要显示展开 */
function componentsFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return null
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list) || list.length === 0) return null
    return list.map((item) => ({
      foodId: typeof item?.foodId === 'string' ? item.foodId : null,
      name: String(item?.name ?? ''),
      grams: num(Number(item?.grams)) ?? 0,
      kcal: num(Number(item?.kcal)) ?? 0,
      protein: num(Number(item?.protein)) ?? 0,
      carbs: num(Number(item?.carbs)) ?? 0,
      fat: num(Number(item?.fat)) ?? 0,
    }))
  } catch {
    return null
  }
}

function mealRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    name: row.name,
    items: mealItemsFromDb(row.items),
    photo: typeof row.photo === 'string' && row.photo !== '' ? row.photo : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

function mealBriefRow(row) {
  if (!row) return undefined
  const meal = mealRow({ ...row, photo: null })
  delete meal.photo
  return { ...meal, hasPhoto: Boolean(row.hasPhoto) }
}

/**
 * 收票据图列的历史形态：旧行存单张 data URL，新行存 JSON 数组字符串。
 * 读回统一成数组；坏值直接丢掉，上限 9 张。
 */
function financePhotosFromDb(value) {
  if (typeof value !== 'string' || value === '') return []
  if (value.startsWith('[')) {
    try {
      const parsed = JSON.parse(value)
      return Array.isArray(parsed)
        ? parsed
            .filter((item) => typeof item === 'string' && item.startsWith('data:image/'))
            .slice(0, 9)
        : []
    } catch {
      return []
    }
  }
  return value.startsWith('data:image/') ? [value] : []
}

/** 写入前归一：数组 → JSON 文本（空数组存 null，hasPhoto 判断照旧）；旧单张字段透传 */
function financePhotosToDb(entry) {
  const photos = Array.isArray(entry.photos)
    ? entry.photos
        .filter((item) => typeof item === 'string' && item.startsWith('data:image/'))
        .slice(0, 9)
    : typeof entry.photo === 'string' && entry.photo.startsWith('data:image/')
      ? [entry.photo]
      : []
  return photos.length > 0 ? JSON.stringify(photos) : null
}

/** 经济行：坏值统一兜底，金额一律收成正数 */
function financeRow(row) {
  if (!row) return undefined
  return {
    id: row.id,
    code: row.code ?? '',
    dateKey: row.dateKey,
    time: row.time ?? '',
    kind: row.kind === 'income' ? 'income' : 'expense',
    category: row.category ?? '',
    name: row.name ?? '',
    amount: Math.abs(num(row.amount) ?? 0),
    photos: financePhotosFromDb(row.photo),
    note: row.note ?? '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

function financeBriefRow(row) {
  if (!row) return undefined
  const finance = financeRow({ ...row, photo: null })
  delete finance.photos
  return { ...finance, hasPhoto: Boolean(row.hasPhoto) }
}

/**
 * 日程行：重复日期 / doneDays 是 JSON 文本，读出来还原成数组，坏了当空。
 * remind 在 SQLite 里是 0/1，这里统一回布尔。
 */
function scheduleRow(row) {
  if (!row) return undefined
  const repeat = ['daily', 'weekly', 'monthly', 'yearly'].includes(row.repeat) ? row.repeat : 'none'
  return {
    id: row.id,
    code: row.code ?? '',
    dateKey: row.dateKey,
    endDate: row.endDate ?? null,
    time: row.time ?? '',
    title: row.title ?? '',
    note: row.note ?? '',
    repeat,
    weeklyDays: repeat === 'weekly' ? weeklyDaysFromDb(row.weeklyDays) : [],
    monthlyDays: repeat === 'monthly' ? monthlyDaysFromDb(row.monthlyDays) : [],
    yearlyDates: repeat === 'yearly' ? yearlyDatesFromDb(row.yearlyDates) : [],
    remind: row.remind === 1 || row.remind === true,
    doneAt: num(row.doneAt),
    doneDays: doneDaysFromDb(row.doneDays),
    checkIns: scheduleCheckInsFromDb(row.checkIns, row.id),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
  }
}

function stableScheduleCode(seed) {
  let hash = 0x811c9dc5
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0').slice(-7)
}

function scheduleCheckInsFromDb(value, scheduleId = '') {
  if (typeof value !== 'string' || value.trim() === '') return []
  try {
    const list = JSON.parse(value)
    if (!Array.isArray(list)) return []
    const picked = list
      .map((raw) => {
        if (!raw || typeof raw !== 'object') return null
        const dateKey = typeof raw.dateKey === 'string' ? raw.dateKey : ''
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null
        const [year, month, day] = dateKey.split('-').map(Number)
        const date = new Date(year, month - 1, day)
        if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
        const pickPhoto = (candidate) => {
          if (!candidate || typeof candidate !== 'object') return null
          const id = typeof candidate.id === 'string' ? candidate.id : ''
          const dataUrl = typeof candidate.dataUrl === 'string' ? candidate.dataUrl : ''
          const width = Number(candidate.width)
          const height = Number(candidate.height)
          return id && dataUrl.startsWith('data:image/') && width > 0 && height > 0
            ? { id, dataUrl, width, height }
            : null
        }
        // 新数据是 photos 数组；旧行只有单张 photo，读成一张的数组
        const legacy = pickPhoto(raw.photo)
        const photos = Array.isArray(raw.photos)
          ? raw.photos.map(pickPhoto).filter(Boolean).slice(0, 9)
          : legacy
            ? [legacy]
            : []
        return {
          code: typeof raw.code === 'string' && /^[0-9a-f]{7}$/i.test(raw.code)
            ? raw.code.toLowerCase()
            : stableScheduleCode(`${scheduleId}:${dateKey}`),
          dateKey,
          note: typeof raw.note === 'string' ? raw.note.slice(0, 500) : '',
          photos,
          recordedAt: raw.recordedAt === null ? null : num(raw.recordedAt) ?? null,
        }
      })
      .filter(Boolean)
    const unique = new Map()
    for (const checkIn of picked) unique.set(checkIn.dateKey, checkIn)
    return [...unique.values()]
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
      .slice(-400)
  } catch {
    return []
  }
}

function weeklyDaysFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return [
      ...new Set(
        list
          .map((day) => Number(day))
          .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7),
      ),
    ].sort((a, b) => a - b)
  } catch {
    return []
  }
}

function monthlyDaysFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return [...new Set(list.map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 31))]
      .sort((a, b) => a - b)
  } catch {
    return []
  }
}

function yearlyDatesFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return [...new Set(list.filter((value) => {
      if (typeof value !== 'string' || !/^[0-9]{2}-[0-9]{2}$/.test(value)) return false
      const [month, day] = value.split('-').map(Number)
      const date = new Date(2000, month - 1, day)
      return date.getFullYear() === 2000 && date.getMonth() === month - 1 && date.getDate() === day
    }))].sort()
  } catch {
    return []
  }
}

function doneDaysFromDb(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return [...new Set(list.filter((day) => typeof day === 'string'))].sort().slice(-400)
  } catch {
    return []
  }
}

/**
 * 打开（不存在就建）数据库，返回一个只有 `call` 和 `close` 的对象。
 * `call` 的方法名必须命中下面的白名单，渲染进程没法拼任意 SQL 进来。
 */
function createDatabase(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  // WAL：写入不阻塞读取，断电时也更容易恢复
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = NORMAL')
  db.exec(SCHEMA)
  // 旧版测量表把腰围设为 NOT NULL。重建为可空字段，才能支持只量其他项目。
  const measurementInfo = db.prepare('PRAGMA table_info(healthMeasurements)').all()
  const oldWaist = measurementInfo.find((row) => row.name === 'waistCm')
  if (oldWaist && oldWaist.notnull === 1) {
    db.exec(`
      BEGIN;
      CREATE TABLE healthMeasurements_next (
        dateKey TEXT PRIMARY KEY,
        waistCm REAL, abdomenCm REAL, chestCm REAL, upperArmCm REAL,
        thighCm REAL, calfCm REAL, neckCm REAL, bodyFatPct REAL,
        createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER
      );
      INSERT INTO healthMeasurements_next (dateKey, waistCm, createdAt, updatedAt, deletedAt)
        SELECT dateKey, waistCm, createdAt, updatedAt, deletedAt FROM healthMeasurements;
      DROP TABLE healthMeasurements;
      ALTER TABLE healthMeasurements_next RENAME TO healthMeasurements;
      CREATE INDEX idx_measurements_trash ON healthMeasurements(deletedAt);
      COMMIT;
    `)
  }
  // 如果数据库来自中间开发版本，只补缺列，不覆盖已有测量值。
  const measurementColumns = new Set(
    db.prepare('PRAGMA table_info(healthMeasurements)').all().map((row) => row.name),
  )
  for (const column of ['waistCm', 'abdomenCm', 'chestCm', 'upperArmCm', 'thighCm', 'calfCm', 'neckCm', 'bodyFatPct']) {
    if (!measurementColumns.has(column))
      db.exec(`ALTER TABLE healthMeasurements ADD COLUMN ${column} REAL`)
  }
  // 旧库补列：CREATE TABLE IF NOT EXISTS 不会给已经存在的表加列
  const intakeColumns = new Set(
    db.prepare('PRAGMA table_info(healthIntakes)').all().map((row) => row.name),
  )
  const scheduleColumns = new Set(
    db.prepare('PRAGMA table_info(schedules)').all().map((row) => row.name),
  )
  if (!scheduleColumns.has('endDate')) db.exec('ALTER TABLE schedules ADD COLUMN endDate TEXT')
  if (!scheduleColumns.has('checkIns'))
    db.exec("ALTER TABLE schedules ADD COLUMN checkIns TEXT NOT NULL DEFAULT '[]'")
  if (!scheduleColumns.has('monthlyDays'))
    db.exec("ALTER TABLE schedules ADD COLUMN monthlyDays TEXT NOT NULL DEFAULT '[]'")
  if (!scheduleColumns.has('yearlyDates'))
    db.exec("ALTER TABLE schedules ADD COLUMN yearlyDates TEXT NOT NULL DEFAULT '[]'")
  if (!intakeColumns.has('mealId')) db.exec('ALTER TABLE healthIntakes ADD COLUMN mealId TEXT')
  if (!intakeColumns.has('components')) db.exec('ALTER TABLE healthIntakes ADD COLUMN components TEXT')
  if (!intakeColumns.has('tdeeSnapshot')) db.exec('ALTER TABLE healthIntakes ADD COLUMN tdeeSnapshot REAL')
  if (!intakeColumns.has('targetKcalSnapshot'))
    db.exec('ALTER TABLE healthIntakes ADD COLUMN targetKcalSnapshot REAL')
  if (!intakeColumns.has('proteinTargetSnapshot'))
    db.exec('ALTER TABLE healthIntakes ADD COLUMN proteinTargetSnapshot REAL')
  const profileColumns = new Set(
    db.prepare('PRAGMA table_info(healthProfile)').all().map((row) => row.name),
  )
  if (!profileColumns.has('weighDay'))
    db.exec('ALTER TABLE healthProfile ADD COLUMN weighDay INTEGER')
  if (!profileColumns.has('weighTime'))
    db.exec("ALTER TABLE healthProfile ADD COLUMN weighTime TEXT NOT NULL DEFAULT '07:00'")
  if (!profileColumns.has('weighIns'))
    db.exec("ALTER TABLE healthProfile ADD COLUMN weighIns TEXT NOT NULL DEFAULT '[]'")
  if (!profileColumns.has('goals'))
    db.exec("ALTER TABLE healthProfile ADD COLUMN goals TEXT NOT NULL DEFAULT '[]'")
  if (!profileColumns.has('trainingPlan'))
    db.exec('ALTER TABLE healthProfile ADD COLUMN trainingPlan TEXT')
  if (!profileColumns.has('idealBedtime'))
    db.exec("ALTER TABLE healthProfile ADD COLUMN idealBedtime TEXT NOT NULL DEFAULT '23:00'")
  if (!profileColumns.has('idealWakeTime'))
    db.exec("ALTER TABLE healthProfile ADD COLUMN idealWakeTime TEXT NOT NULL DEFAULT '07:00'")
  const foodColumns = new Set(
    db.prepare('PRAGMA table_info(healthFoods)').all().map((row) => row.name),
  )
  if (!foodColumns.has('code')) db.exec('ALTER TABLE healthFoods ADD COLUMN code TEXT')
  if (!foodColumns.has('photo')) db.exec('ALTER TABLE healthFoods ADD COLUMN photo TEXT')
  if (!foodColumns.has('tags')) db.exec("ALTER TABLE healthFoods ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'")
  const mealColumns = new Set(
    db.prepare('PRAGMA table_info(healthMeals)').all().map((row) => row.name),
  )
  if (!mealColumns.has('photo')) db.exec('ALTER TABLE healthMeals ADD COLUMN photo TEXT')
  if (!intakeColumns.has('code')) db.exec('ALTER TABLE healthIntakes ADD COLUMN code TEXT')
  // 训练消耗大卡：老库补一列，新库建表时就有
  const trainingColumns = new Set(
    db.prepare('PRAGMA table_info(healthTrainings)').all().map((row) => row.name),
  )
  if (!trainingColumns.has('kcalBurned'))
    db.exec('ALTER TABLE healthTrainings ADD COLUMN kcalBurned REAL')
  const stampColumns = new Set(
    db.prepare('PRAGMA table_info(diaryStamps)').all().map((row) => row.name),
  )
  if (!stampColumns.has('code')) db.exec('ALTER TABLE diaryStamps ADD COLUMN code TEXT')
  // 日记与随记的图片字段：老库补一个空数组列，新写入直接带上
  if (!stampColumns.has('images'))
    db.exec("ALTER TABLE diaryStamps ADD COLUMN images TEXT NOT NULL DEFAULT '[]'")
  if (!stampColumns.has('tags'))
    db.exec("ALTER TABLE diaryStamps ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'")
  const entryColumns = new Set(
    db.prepare('PRAGMA table_info(diaryEntries)').all().map((row) => row.name),
  )
  if (!entryColumns.has('images'))
    db.exec("ALTER TABLE diaryEntries ADD COLUMN images TEXT NOT NULL DEFAULT '[]'")
  if (!entryColumns.has('tags'))
    db.exec("ALTER TABLE diaryEntries ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'")
  // 睡眠的夜醒次数 / 累计分钟：老库补两列，新库建表时就有
  const sleepColumns = new Set(
    db.prepare('PRAGMA table_info(healthSleeps)').all().map((row) => row.name),
  )
  if (!sleepColumns.has('wakeCount'))
    db.exec('ALTER TABLE healthSleeps ADD COLUMN wakeCount INTEGER')
  if (!sleepColumns.has('wakeMinutes'))
    db.exec('ALTER TABLE healthSleeps ADD COLUMN wakeMinutes INTEGER')
  if (!sleepColumns.has('wakeEvents'))
    db.exec("ALTER TABLE healthSleeps ADD COLUMN wakeEvents TEXT NOT NULL DEFAULT '[]'")
  if (!sleepColumns.has('naps'))
    db.exec("ALTER TABLE healthSleeps ADD COLUMN naps TEXT NOT NULL DEFAULT '[]'")
  if (!sleepColumns.has('stageEvents'))
    db.exec("ALTER TABLE healthSleeps ADD COLUMN stageEvents TEXT NOT NULL DEFAULT '[]'")
  // 睡眠分期：老库补三列，缺失表示没记
  if (!sleepColumns.has('deepMinutes'))
    db.exec('ALTER TABLE healthSleeps ADD COLUMN deepMinutes INTEGER')
  if (!sleepColumns.has('lightMinutes'))
    db.exec('ALTER TABLE healthSleeps ADD COLUMN lightMinutes INTEGER')
  if (!sleepColumns.has('remMinutes'))
    db.exec('ALTER TABLE healthSleeps ADD COLUMN remMinutes INTEGER')
  // 经济：老库补短编号、收支方向与分类，老数据按支出读取
  const financeColumns = new Set(
    db.prepare('PRAGMA table_info(financeEntries)').all().map((row) => row.name),
  )
  if (!financeColumns.has('code')) db.exec('ALTER TABLE financeEntries ADD COLUMN code TEXT')
  if (!financeColumns.has('kind'))
    db.exec("ALTER TABLE financeEntries ADD COLUMN kind TEXT NOT NULL DEFAULT 'expense'")
  if (!financeColumns.has('category'))
    db.exec("ALTER TABLE financeEntries ADD COLUMN category TEXT NOT NULL DEFAULT ''")
  if (!financeColumns.has('time'))
    db.exec("ALTER TABLE financeEntries ADD COLUMN time TEXT NOT NULL DEFAULT '00:00:00'")
  if (!financeColumns.has('photo')) db.exec('ALTER TABLE financeEntries ADD COLUMN photo TEXT')
  const outboxColumns = new Set(db.prepare('PRAGMA table_info(cloudOutbox)').all().map((row) => row.name))
  if (!outboxColumns.has('operation')) {
    db.exec("ALTER TABLE cloudOutbox ADD COLUMN operation TEXT NOT NULL DEFAULT 'upsert'")
  }
  // 旧记录补上 7 位短编号；新记录写入时自己带
  const fillCode = "substr(lower(hex(randomblob(4))), 1, 7)"
  db.exec(`UPDATE healthFoods SET code = ${fillCode} WHERE code IS NULL OR code = ''`)
  db.exec(`UPDATE healthIntakes SET code = ${fillCode} WHERE code IS NULL OR code = ''`)
  db.exec(`UPDATE diaryStamps SET code = ${fillCode} WHERE code IS NULL OR code = ''`)
  db.exec(`UPDATE financeEntries SET code = ${fillCode} WHERE code IS NULL OR code = ''`)

  const trackedTables = [
    ['diaryEntries', 'diaryEntry', 'id'],
    ['diaryDays', 'diaryDay', 'dateKey'],
    ['diaryStamps', 'diaryStamp', 'id'],
    ['diaryPresets', 'diaryPreset', 'id'],
    ['healthProfile', 'healthProfile', 'id'],
    ['healthFoods', 'healthFood', 'id'],
    ['healthIntakes', 'healthIntake', 'id'],
    ['healthMeals', 'healthMeal', 'id'],
    ['healthSleeps', 'healthSleep', 'id'],
    ['healthTrainings', 'healthTraining', 'id'],
    ['healthMeasurements', 'healthMeasurement', 'dateKey'],
    ['financeEntries', 'financeEntry', 'id'],
    ['schedules', 'schedule', 'id'],
  ]
  for (const [table, entityType, keyColumn] of trackedTables) {
    const key = (row) => `'${entityType}:' || CAST(${row}.${keyColumn} AS TEXT)`
    const entityId = (row) => `CAST(${row}.${keyColumn} AS TEXT)`
    for (const action of ['INSERT', 'UPDATE', 'DELETE']) {
      const row = action === 'DELETE' ? 'OLD' : 'NEW'
      const operation = action === 'DELETE' ? 'delete' : 'upsert'
      const changedAt = `COALESCE(${row}.updatedAt, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))`
      const trigger = `cloud_outbox_${table}_${action.toLowerCase()}`
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS ${trigger}
        AFTER ${action} ON ${table}
        BEGIN
          INSERT INTO cloudOutbox (key, entityType, entityId, changeId, changedAt, operation)
          VALUES (${key(row)}, '${entityType}', ${entityId(row)}, lower(hex(randomblob(16))), ${changedAt}, '${operation}')
          ON CONFLICT(key) DO UPDATE SET
            entityType = excluded.entityType,
            entityId = excluded.entityId,
            changeId = excluded.changeId,
            changedAt = excluded.changedAt,
            operation = excluded.operation;
        END;
      `)
    }
  }
  db.exec('PRAGMA user_version = 10')

  const cloudRecordReaders = {
    diaryEntry: [db.prepare('SELECT * FROM diaryEntries WHERE id = ?'), entryRow],
    diaryDay: [db.prepare('SELECT * FROM diaryDays WHERE dateKey = ?'), dayRow],
    diaryStamp: [db.prepare('SELECT * FROM diaryStamps WHERE id = ?'), stampRow],
    diaryPreset: [db.prepare('SELECT * FROM diaryPresets WHERE id = ?'), presetRow],
    healthProfile: [db.prepare('SELECT * FROM healthProfile WHERE id = ?'), profileRow],
    healthFood: [db.prepare('SELECT * FROM healthFoods WHERE id = ?'), foodRow],
    healthIntake: [db.prepare('SELECT * FROM healthIntakes WHERE id = ?'), intakeRow],
    healthMeal: [db.prepare('SELECT * FROM healthMeals WHERE id = ?'), mealRow],
    healthSleep: [db.prepare('SELECT * FROM healthSleeps WHERE id = ?'), sleepRow],
    healthTraining: [db.prepare('SELECT * FROM healthTrainings WHERE id = ?'), trainingRow],
    healthMeasurement: [db.prepare('SELECT * FROM healthMeasurements WHERE dateKey = ?'), measurementRow],
    financeEntry: [db.prepare('SELECT * FROM financeEntries WHERE id = ?'), financeRow],
    schedule: [db.prepare('SELECT * FROM schedules WHERE id = ?'), scheduleRow],
  }

  const q = {
    entriesOfDay: db.prepare(
      'SELECT * FROM diaryEntries WHERE dateKey = ? AND deletedAt IS NULL ORDER BY createdAt ASC',
    ),
    briefEntriesOfDay: db.prepare(
      `SELECT id, code, dateKey, createdAt, updatedAt, content, tags, deletedAt,
              CASE WHEN json_valid(images) THEN json_array_length(images) ELSE 0 END AS imageCount
       FROM diaryEntries WHERE dateKey = ? AND deletedAt IS NULL ORDER BY createdAt ASC`,
    ),
    entryByCode: db.prepare('SELECT * FROM diaryEntries WHERE code = ? LIMIT 1'),
    updateContent: db.prepare(
      'UPDATE diaryEntries SET content = ?, images = ?, dateKey = COALESCE(?, dateKey), updatedAt = ? WHERE id = ?',
    ),
    pendingCloudEntryChanges: db.prepare(
      `SELECT o.key AS outboxKey, o.entityType, o.entityId, o.changeId, o.changedAt, o.operation,
              e.id, e.code, e.dateKey, e.createdAt, e.updatedAt, e.content, e.images, e.tags, e.deletedAt
       FROM cloudOutbox o LEFT JOIN diaryEntries e ON e.id = o.entityId
       WHERE o.entityType = 'diaryEntry' ORDER BY o.changedAt ASC LIMIT ?`,
    ),
    pendingCloudChanges: db.prepare(
      'SELECT key, entityType, entityId, changeId, changedAt, operation FROM cloudOutbox ORDER BY changedAt ASC LIMIT ?',
    ),
    acknowledgeCloudChange: db.prepare(
      'DELETE FROM cloudOutbox WHERE key = ? AND changeId = ?',
    ),
    getCloudSyncState: db.prepare('SELECT value FROM cloudSyncState WHERE key = ?'),
    setCloudSyncState: db.prepare(
      `INSERT INTO cloudSyncState (key, value, updatedAt) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt`,
    ),
    deleteCloudSyncState: db.prepare('DELETE FROM cloudSyncState WHERE key = ?'),
    removeEntry: db.prepare('UPDATE diaryEntries SET deletedAt = ? WHERE id = ?'),
    setEntryTags: db.prepare('UPDATE diaryEntries SET tags = ?, updatedAt = ? WHERE id = ?'),
    restoreEntry: db.prepare('UPDATE diaryEntries SET deletedAt = NULL WHERE id = ?'),
    dayInfo: db.prepare('SELECT * FROM diaryDays WHERE dateKey = ?'),
    upsertDay: db.prepare(
      `INSERT INTO diaryDays (dateKey, weather, updatedAt) VALUES (?, ?, ?)
       ON CONFLICT(dateKey) DO UPDATE SET weather = excluded.weather, updatedAt = excluded.updatedAt`,
    ),
    stampsOfDay: db.prepare(
      `SELECT * FROM diaryStamps WHERE dateKey = ? AND deletedAt IS NULL
       ORDER BY time ASC, createdAt ASC, id ASC`,
    ),
    briefStampsOfDay: db.prepare(
      `SELECT id, code, dateKey, time, content, tags, createdAt, updatedAt, deletedAt,
              CASE WHEN json_valid(images) THEN json_array_length(images) ELSE 0 END AS imageCount
       FROM diaryStamps WHERE dateKey = ? AND deletedAt IS NULL
       ORDER BY time ASC, createdAt ASC, id ASC`,
    ),
    stampById: db.prepare('SELECT * FROM diaryStamps WHERE id = ? LIMIT 1'),
    removeStamp: db.prepare('UPDATE diaryStamps SET deletedAt = ? WHERE id = ?'),
    setStampTags: db.prepare('UPDATE diaryStamps SET tags = ?, updatedAt = ? WHERE id = ?'),
    restoreStamp: db.prepare('UPDATE diaryStamps SET deletedAt = NULL WHERE id = ?'),
    trashedEntries: db.prepare(
      'SELECT * FROM diaryEntries WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    trashedStamps: db.prepare(
      'SELECT * FROM diaryStamps WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    purgeEntry: db.prepare('DELETE FROM diaryEntries WHERE id = ?'),
    purgeStamp: db.prepare('DELETE FROM diaryStamps WHERE id = ?'),
    everyEntry: db.prepare('SELECT * FROM diaryEntries'),
    everyStamp: db.prepare('SELECT * FROM diaryStamps'),
    briefEntries: db.prepare(
      `SELECT id, code, dateKey, createdAt, updatedAt, content, tags, deletedAt,
              CASE WHEN json_valid(images) THEN json_array_length(images) ELSE 0 END AS imageCount
       FROM diaryEntries`,
    ),
    briefStamps: db.prepare(
      `SELECT id, code, dateKey, time, content, tags, createdAt, updatedAt, deletedAt,
              CASE WHEN json_valid(images) THEN json_array_length(images) ELSE 0 END AS imageCount
       FROM diaryStamps`,
    ),
    composeFinanceBriefs: db.prepare(
      `SELECT id, code, dateKey, time, kind, category, name, amount, note, createdAt, updatedAt,
              deletedAt, photo IS NOT NULL AND photo != '' AS hasPhoto
       FROM financeEntries`,
    ),
    everyDay: db.prepare('SELECT * FROM diaryDays'),
    everyPreset: db.prepare('SELECT * FROM diaryPresets'),
    countEntries: db.prepare('SELECT COUNT(*) AS n FROM diaryEntries WHERE deletedAt IS NULL'),
    countStamps: db.prepare('SELECT COUNT(*) AS n FROM diaryStamps WHERE deletedAt IS NULL'),
    countDays: db.prepare('SELECT COUNT(*) AS n FROM diaryDays'),
    countPresets: db.prepare('SELECT COUNT(*) AS n FROM diaryPresets WHERE deletedAt IS NULL'),
    countSchedules: db.prepare('SELECT COUNT(*) AS n FROM schedules WHERE deletedAt IS NULL'),
    countFoods: db.prepare('SELECT COUNT(*) AS n FROM healthFoods WHERE deletedAt IS NULL'),
    countMeals: db.prepare('SELECT COUNT(*) AS n FROM healthMeals WHERE deletedAt IS NULL'),
    countIntakes: db.prepare('SELECT COUNT(*) AS n FROM healthIntakes WHERE deletedAt IS NULL'),
    countSleeps: db.prepare('SELECT COUNT(*) AS n FROM healthSleeps WHERE deletedAt IS NULL'),
    countMeasurements: db.prepare('SELECT COUNT(*) AS n FROM healthMeasurements WHERE deletedAt IS NULL'),
    countTrainings: db.prepare('SELECT COUNT(*) AS n FROM healthTrainings WHERE deletedAt IS NULL'),
    countFinance: db.prepare('SELECT COUNT(*) AS n FROM financeEntries WHERE deletedAt IS NULL'),
    allEntryIds: db.prepare('SELECT id FROM diaryEntries'),
    allStampIds: db.prepare('SELECT id FROM diaryStamps'),
    allDayKeys: db.prepare('SELECT dateKey FROM diaryDays'),
    allPresetIds: db.prepare('SELECT id FROM diaryPresets'),
    upsertEntry: db.prepare(
      `INSERT INTO diaryEntries (id, code, dateKey, createdAt, updatedAt, content, images, tags, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         dateKey = excluded.dateKey,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         content = excluded.content,
         images = excluded.images,
         tags = excluded.tags,
         deletedAt = excluded.deletedAt`,
    ),
    upsertStamp: db.prepare(
      `INSERT INTO diaryStamps (id, code, dateKey, time, content, images, tags, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         dateKey = excluded.dateKey,
         time = excluded.time,
         content = excluded.content,
         images = excluded.images,
         tags = excluded.tags,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),

    // ─────────── 预设库 ───────────
    diaryPresets: db.prepare(
      'SELECT * FROM diaryPresets WHERE deletedAt IS NULL ORDER BY kind ASC, name ASC, id ASC',
    ),
    trashedPresets: db.prepare(
      'SELECT * FROM diaryPresets WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    upsertPreset: db.prepare(
      `INSERT INTO diaryPresets (id, code, kind, name, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         kind = excluded.kind,
         name = excluded.name,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
    removePreset: db.prepare('UPDATE diaryPresets SET deletedAt = ? WHERE id = ?'),
    restorePreset: db.prepare('UPDATE diaryPresets SET deletedAt = NULL WHERE id = ?'),
    purgePreset: db.prepare('DELETE FROM diaryPresets WHERE id = ?'),
    purgeTrashedPresets: db.prepare('DELETE FROM diaryPresets WHERE deletedAt IS NOT NULL'),

    // ─────────── 健康 ───────────
    healthProfile: db.prepare("SELECT * FROM healthProfile WHERE id = 'me'"),
    upsertProfile: db.prepare(
      `INSERT INTO healthProfile
         (id, sex, age, heightCm, weightKg, weightAt, activity, tdee, targetKcal, proteinTarget, plan, note,
          weighDay, weighTime, weighIns, goals, trainingPlan, idealBedtime, idealWakeTime, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         sex = excluded.sex,
         age = excluded.age,
         heightCm = excluded.heightCm,
         weightKg = excluded.weightKg,
         weightAt = excluded.weightAt,
         activity = excluded.activity,
         tdee = excluded.tdee,
         targetKcal = excluded.targetKcal,
         proteinTarget = excluded.proteinTarget,
         plan = excluded.plan,
         note = excluded.note,
         weighDay = excluded.weighDay,
         weighTime = excluded.weighTime,
         weighIns = excluded.weighIns,
         goals = excluded.goals,
         trainingPlan = excluded.trainingPlan,
         idealBedtime = excluded.idealBedtime,
         idealWakeTime = excluded.idealWakeTime,
         updatedAt = excluded.updatedAt`,
    ),
    healthFoods: db.prepare('SELECT * FROM healthFoods WHERE deletedAt IS NULL ORDER BY name ASC'),
    healthFoodBriefs: db.prepare(
      `SELECT id, code, name, tags, kcal, protein, carbs, fat, servingName, servingGrams,
              photo IS NOT NULL AND photo != '' AS hasPhoto, createdAt, updatedAt, deletedAt
       FROM healthFoods WHERE deletedAt IS NULL ORDER BY name ASC`,
    ),
    healthFoodById: db.prepare('SELECT * FROM healthFoods WHERE id = ? LIMIT 1'),
    healthFoodPhoto: db.prepare('SELECT photo, deletedAt FROM healthFoods WHERE id = ? LIMIT 1'),
    foodById: db.prepare('SELECT * FROM healthFoods WHERE id = ?'),
    upsertFood: db.prepare(
      `INSERT INTO healthFoods
         (id, code, name, kcal, protein, carbs, fat, servingName, servingGrams, photo, tags, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         name = excluded.name,
         kcal = excluded.kcal,
         protein = excluded.protein,
         carbs = excluded.carbs,
         fat = excluded.fat,
         servingName = excluded.servingName,
         servingGrams = excluded.servingGrams,
         photo = excluded.photo,
         tags = excluded.tags,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
    removeFood: db.prepare('UPDATE healthFoods SET deletedAt = ? WHERE id = ?'),
    trashedFoods: db.prepare(
      'SELECT * FROM healthFoods WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    restoreFood: db.prepare('UPDATE healthFoods SET deletedAt = NULL WHERE id = ?'),
    purgeFood: db.prepare('DELETE FROM healthFoods WHERE id = ?'),
    purgeTrashedFoods: db.prepare('DELETE FROM healthFoods WHERE deletedAt IS NOT NULL'),
    intakesOfDay: db.prepare(
      'SELECT * FROM healthIntakes WHERE dateKey = ? AND deletedAt IS NULL ORDER BY time ASC',
    ),
    intakesBetween: db.prepare(
      'SELECT * FROM healthIntakes WHERE dateKey >= ? AND dateKey <= ? AND deletedAt IS NULL ORDER BY dateKey ASC, time ASC',
    ),
    intakeDays: db.prepare(
      'SELECT DISTINCT dateKey FROM healthIntakes WHERE deletedAt IS NULL',
    ),
    upsertIntake: db.prepare(
      `INSERT INTO healthIntakes
         (id, code, dateKey, time, foodId, name, grams, kcal, protein, carbs, fat, source, mealId, components, tdeeSnapshot, targetKcalSnapshot, proteinTargetSnapshot, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         dateKey = excluded.dateKey,
         time = excluded.time,
         foodId = excluded.foodId,
         name = excluded.name,
         grams = excluded.grams,
         kcal = excluded.kcal,
         protein = excluded.protein,
         carbs = excluded.carbs,
         fat = excluded.fat,
         source = excluded.source,
         mealId = excluded.mealId,
         components = excluded.components,
         tdeeSnapshot = excluded.tdeeSnapshot,
         targetKcalSnapshot = excluded.targetKcalSnapshot,
         proteinTargetSnapshot = excluded.proteinTargetSnapshot,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
    removeIntake: db.prepare('UPDATE healthIntakes SET deletedAt = ? WHERE id = ?'),
    restoreIntake: db.prepare('UPDATE healthIntakes SET deletedAt = NULL WHERE id = ?'),
    trashedIntakes: db.prepare(
      'SELECT * FROM healthIntakes WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    purgeIntake: db.prepare('DELETE FROM healthIntakes WHERE id = ?'),
    purgeTrashedIntakes: db.prepare('DELETE FROM healthIntakes WHERE deletedAt IS NOT NULL'),
    sleepOfDay: db.prepare(
      'SELECT * FROM healthSleeps WHERE dateKey = ? AND deletedAt IS NULL LIMIT 1',
    ),
    sleepsBetween: db.prepare(
      'SELECT * FROM healthSleeps WHERE dateKey >= ? AND dateKey <= ? AND deletedAt IS NULL ORDER BY dateKey ASC',
    ),
    financeOfMonth: db.prepare(
      'SELECT * FROM financeEntries WHERE dateKey LIKE ? AND deletedAt IS NULL ORDER BY dateKey DESC, createdAt DESC',
    ),
    financeBriefsOfMonth: db.prepare(
      `SELECT id, code, dateKey, time, kind, category, name, amount, note, createdAt, updatedAt,
              deletedAt, photo IS NOT NULL AND photo != '' AS hasPhoto
       FROM financeEntries WHERE dateKey LIKE ? AND deletedAt IS NULL ORDER BY dateKey DESC, createdAt DESC`,
    ),
    financeById: db.prepare('SELECT * FROM financeEntries WHERE id = ? LIMIT 1'),
    financePhoto: db.prepare('SELECT photo, deletedAt FROM financeEntries WHERE id = ? LIMIT 1'),
    financeDays: db.prepare(
      'SELECT DISTINCT dateKey FROM financeEntries WHERE deletedAt IS NULL',
    ),
    activityEntries: db.prepare(
      'SELECT dateKey, COUNT(*) AS n FROM diaryEntries WHERE deletedAt IS NULL AND dateKey >= ? AND dateKey <= ? GROUP BY dateKey',
    ),
    activityStamps: db.prepare(
      'SELECT dateKey, COUNT(*) AS n FROM diaryStamps WHERE deletedAt IS NULL AND dateKey >= ? AND dateKey <= ? GROUP BY dateKey',
    ),
    activityIntakes: db.prepare(
      'SELECT dateKey, COUNT(*) AS n FROM healthIntakes WHERE deletedAt IS NULL AND dateKey >= ? AND dateKey <= ? GROUP BY dateKey',
    ),
    activitySleeps: db.prepare(
      'SELECT dateKey, COUNT(*) AS n FROM healthSleeps WHERE deletedAt IS NULL AND dateKey >= ? AND dateKey <= ? GROUP BY dateKey',
    ),
    activityTrainings: db.prepare(
      'SELECT dateKey, COUNT(*) AS n FROM healthTrainings WHERE deletedAt IS NULL AND dateKey >= ? AND dateKey <= ? GROUP BY dateKey',
    ),
    activityFinance: db.prepare(
      'SELECT dateKey, COUNT(*) AS n FROM financeEntries WHERE deletedAt IS NULL AND dateKey >= ? AND dateKey <= ? GROUP BY dateKey',
    ),
    removeFinance: db.prepare('UPDATE financeEntries SET deletedAt = ? WHERE id = ?'),
    restoreFinance: db.prepare('UPDATE financeEntries SET deletedAt = NULL WHERE id = ?'),
    trashedFinance: db.prepare(
      'SELECT * FROM financeEntries WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    purgeFinance: db.prepare('DELETE FROM financeEntries WHERE id = ?'),
    purgeTrashedFinance: db.prepare('DELETE FROM financeEntries WHERE deletedAt IS NOT NULL'),
    schedules: db.prepare(
      'SELECT * FROM schedules WHERE deletedAt IS NULL ORDER BY dateKey ASC, time ASC, createdAt ASC',
    ),
    trashedSchedules: db.prepare(
      'SELECT * FROM schedules WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    upsertSchedule: db.prepare(
      `INSERT INTO schedules
         (id, code, dateKey, endDate, time, title, note, repeat, weeklyDays, monthlyDays, yearlyDates, remind, doneAt, doneDays, checkIns, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         dateKey = excluded.dateKey,
         endDate = excluded.endDate,
         time = excluded.time,
         title = excluded.title,
         note = excluded.note,
         repeat = excluded.repeat,
         weeklyDays = excluded.weeklyDays,
         monthlyDays = excluded.monthlyDays,
         yearlyDates = excluded.yearlyDates,
         remind = excluded.remind,
         doneAt = excluded.doneAt,
         doneDays = excluded.doneDays,
         checkIns = excluded.checkIns,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
    removeSchedule: db.prepare('UPDATE schedules SET deletedAt = ? WHERE id = ?'),
    restoreSchedule: db.prepare('UPDATE schedules SET deletedAt = NULL WHERE id = ?'),
    purgeSchedule: db.prepare('DELETE FROM schedules WHERE id = ?'),
    purgeTrashedSchedules: db.prepare('DELETE FROM schedules WHERE deletedAt IS NOT NULL'),
    everySchedule: db.prepare('SELECT * FROM schedules'),
    allScheduleIds: db.prepare('SELECT id FROM schedules'),
    sleepDays: db.prepare('SELECT DISTINCT dateKey FROM healthSleeps WHERE deletedAt IS NULL'),
    upsertSleep: db.prepare(
      `INSERT INTO healthSleeps
         (id, code, dateKey, bedtime, wakeTime, quality, deepMinutes, lightMinutes, remMinutes, wakeEvents, stageEvents, naps, wakeCount, wakeMinutes, note, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         dateKey = excluded.dateKey,
         bedtime = excluded.bedtime,
         wakeTime = excluded.wakeTime,
         quality = excluded.quality,
         deepMinutes = excluded.deepMinutes,
         lightMinutes = excluded.lightMinutes,
         remMinutes = excluded.remMinutes,
         wakeEvents = excluded.wakeEvents,
         stageEvents = excluded.stageEvents,
         naps = excluded.naps,
         wakeCount = excluded.wakeCount,
         wakeMinutes = excluded.wakeMinutes,
         note = excluded.note,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
    removeSleep: db.prepare('UPDATE healthSleeps SET deletedAt = ? WHERE id = ?'),
    restoreSleep: db.prepare('UPDATE healthSleeps SET deletedAt = NULL WHERE id = ?'),
    trashedSleeps: db.prepare(
      'SELECT * FROM healthSleeps WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    purgeSleep: db.prepare('DELETE FROM healthSleeps WHERE id = ?'),
    purgeTrashedSleeps: db.prepare('DELETE FROM healthSleeps WHERE deletedAt IS NOT NULL'),
    trainingOfDay: db.prepare(
      `SELECT * FROM healthTrainings WHERE dateKey = ? AND deletedAt IS NULL
       ORDER BY time ASC, createdAt ASC, id ASC`,
    ),
    trainingsBetween: db.prepare(
      `SELECT * FROM healthTrainings WHERE dateKey >= ? AND dateKey <= ? AND deletedAt IS NULL
       ORDER BY dateKey ASC, time ASC, createdAt ASC, id ASC`,
    ),
    trainingDays: db.prepare(
      'SELECT DISTINCT dateKey FROM healthTrainings WHERE deletedAt IS NULL',
    ),
    latestTraining: db.prepare(
      `SELECT * FROM healthTrainings WHERE deletedAt IS NULL
       ORDER BY dateKey DESC, time DESC, createdAt DESC, id DESC LIMIT 1`,
    ),
    trainingRevision: db.prepare('SELECT updatedAt, deletedAt FROM healthTrainings WHERE id = ?'),
    upsertTraining: db.prepare(
      `INSERT INTO healthTrainings
         (id, code, dateKey, time, kind, title, exercises, durationMin, kcalBurned, feeling, note, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         dateKey = excluded.dateKey,
         time = excluded.time,
         kind = excluded.kind,
         title = excluded.title,
         exercises = excluded.exercises,
         durationMin = excluded.durationMin,
         kcalBurned = excluded.kcalBurned,
         feeling = excluded.feeling,
         note = excluded.note,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
    removeTraining: db.prepare('UPDATE healthTrainings SET deletedAt = ? WHERE id = ?'),
    restoreTraining: db.prepare('UPDATE healthTrainings SET deletedAt = NULL WHERE id = ?'),
    trashedTrainings: db.prepare(
      'SELECT * FROM healthTrainings WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    purgeTraining: db.prepare('DELETE FROM healthTrainings WHERE id = ?'),
    purgeTrashedTrainings: db.prepare('DELETE FROM healthTrainings WHERE deletedAt IS NOT NULL'),
    healthMeals: db.prepare('SELECT * FROM healthMeals WHERE deletedAt IS NULL ORDER BY name ASC'),
    healthMealBriefs: db.prepare(
      `SELECT id, name, items, photo IS NOT NULL AND photo != '' AS hasPhoto,
              createdAt, updatedAt, deletedAt
       FROM healthMeals WHERE deletedAt IS NULL ORDER BY name ASC`,
    ),
    healthMealById: db.prepare('SELECT * FROM healthMeals WHERE id = ? LIMIT 1'),
    healthMealPhoto: db.prepare('SELECT photo, items, deletedAt FROM healthMeals WHERE id = ? LIMIT 1'),
    trashedMeals: db.prepare(
      'SELECT * FROM healthMeals WHERE deletedAt IS NOT NULL ORDER BY deletedAt DESC',
    ),
    upsertMeal: db.prepare(
      `INSERT INTO healthMeals (id, name, items, photo, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         items = excluded.items,
         photo = excluded.photo,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
    removeMeal: db.prepare('UPDATE healthMeals SET deletedAt = ? WHERE id = ?'),
    restoreMeal: db.prepare('UPDATE healthMeals SET deletedAt = NULL WHERE id = ?'),
    purgeMeal: db.prepare('DELETE FROM healthMeals WHERE id = ?'),
    purgeTrashedMeals: db.prepare('DELETE FROM healthMeals WHERE deletedAt IS NOT NULL'),

    // ─────────── 备份：整库导出用 ───────────
    everyFood: db.prepare('SELECT * FROM healthFoods'),
    everyFoodBrief: db.prepare(
      `SELECT id, code, name, tags, kcal, protein, carbs, fat, servingName, servingGrams,
              photo IS NOT NULL AND photo != '' AS hasPhoto, createdAt, updatedAt, deletedAt
       FROM healthFoods`,
    ),
    everyMeal: db.prepare('SELECT * FROM healthMeals'),
    everyMealBrief: db.prepare(
      `SELECT id, name, items, photo IS NOT NULL AND photo != '' AS hasPhoto,
              createdAt, updatedAt, deletedAt
       FROM healthMeals`,
    ),
    everyIntake: db.prepare('SELECT * FROM healthIntakes'),
    everySleep: db.prepare('SELECT * FROM healthSleeps'),
    everyMeasurement: db.prepare('SELECT * FROM healthMeasurements'),
    measurementStoredDay: db.prepare('SELECT * FROM healthMeasurements WHERE dateKey = ? LIMIT 1'),
    measurementOfDay: db.prepare('SELECT * FROM healthMeasurements WHERE dateKey = ? AND deletedAt IS NULL LIMIT 1'),
    measurementsBetween: db.prepare('SELECT * FROM healthMeasurements WHERE dateKey >= ? AND dateKey <= ? AND deletedAt IS NULL ORDER BY dateKey ASC'),
    upsertMeasurement: db.prepare(
      `INSERT INTO healthMeasurements
       (dateKey, waistCm, abdomenCm, chestCm, upperArmCm, thighCm, calfCm, neckCm, bodyFatPct, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(dateKey) DO UPDATE SET waistCm = excluded.waistCm,
         abdomenCm = excluded.abdomenCm, chestCm = excluded.chestCm,
         upperArmCm = excluded.upperArmCm, thighCm = excluded.thighCm,
         calfCm = excluded.calfCm, neckCm = excluded.neckCm,
         bodyFatPct = excluded.bodyFatPct,
         updatedAt = excluded.updatedAt, deletedAt = excluded.deletedAt`,
    ),
    everyTraining: db.prepare('SELECT * FROM healthTrainings'),
    everyFinance: db.prepare('SELECT * FROM financeEntries'),
    allFoodIds: db.prepare('SELECT id FROM healthFoods'),
    allMealIds: db.prepare('SELECT id FROM healthMeals'),
    allIntakeIds: db.prepare('SELECT id FROM healthIntakes'),
    allSleepIds: db.prepare('SELECT id FROM healthSleeps'),
    allTrainingIds: db.prepare('SELECT id FROM healthTrainings'),
    allFinanceIds: db.prepare('SELECT id FROM financeEntries'),

    // ─────────── 经济 ───────────
    upsertFinance: db.prepare(
      `INSERT INTO financeEntries
         (id, code, dateKey, time, kind, category, name, amount, photo, note, createdAt, updatedAt, deletedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         dateKey = excluded.dateKey,
         time = excluded.time,
         kind = excluded.kind,
         category = excluded.category,
         name = excluded.name,
         amount = excluded.amount,
         photo = excluded.photo,
         note = excluded.note,
         createdAt = excluded.createdAt,
         updatedAt = excluded.updatedAt,
         deletedAt = excluded.deletedAt`,
    ),
  }

  function insertEntry(entry) {
    q.upsertEntry.run(
      entry.id,
      entry.code,
      entry.dateKey,
      entry.createdAt,
      entry.updatedAt,
      entry.content ?? '',
      imagesText(entry.images),
      JSON.stringify(cleanTags(entry.tags)),
      entry.deletedAt ?? null,
    )
    return entryRow({ ...entry, deletedAt: entry.deletedAt ?? null })
  }

  function insertStamp(stamp) {
    q.upsertStamp.run(
      stamp.id,
      stamp.code ?? '',
      stamp.dateKey,
      stamp.time,
      stamp.content ?? '',
      imagesText(stamp.images),
      JSON.stringify(cleanTags(stamp.tags)),
      stamp.createdAt,
      stamp.updatedAt,
      stamp.deletedAt ?? null,
    )
    return stampRow({ ...stamp, deletedAt: stamp.deletedAt ?? null })
  }

  function savePreset(preset) {
    q.upsertPreset.run(
      preset.id,
      preset.code ?? '',
      preset.kind === 'place' ? 'place' : 'person',
      preset.name,
      preset.createdAt,
      preset.updatedAt,
      preset.deletedAt ?? null,
    )
    return presetRow({ ...preset, deletedAt: preset.deletedAt ?? null })
  }

  function saveProfile(profile) {
    q.upsertProfile.run(
      'me',
      profile.sex ?? null,
      num(profile.age),
      num(profile.heightCm),
      num(profile.weightKg),
      num(profile.weightAt),
      profile.activity ?? null,
      num(profile.tdee),
      num(profile.targetKcal),
      num(profile.proteinTarget),
      profile.plan ?? '',
      profile.note ?? '',
      num(profile.weighDay),
      profile.weighTime ?? '07:00',
      JSON.stringify(Array.isArray(profile.weighIns) ? profile.weighIns : []),
      JSON.stringify(Array.isArray(profile.goals) ? profile.goals : []),
      profile.trainingPlan && typeof profile.trainingPlan === 'object'
        ? JSON.stringify(profile.trainingPlan)
        : null,
      profile.idealBedtime ?? '23:00',
      profile.idealWakeTime ?? '07:00',
      profile.updatedAt ?? Date.now(),
    )
    return profileRow(q.healthProfile.get())
  }

  function saveFood(food) {
    q.upsertFood.run(
      food.id,
      food.code ?? '',
      food.name,
      num(food.kcal) ?? 0,
      num(food.protein) ?? 0,
      num(food.carbs) ?? 0,
      num(food.fat) ?? 0,
      food.servingName ?? null,
      num(food.servingGrams),
      food.photo ?? null,
      JSON.stringify(cleanTags(food.tags)),
      food.createdAt,
      food.updatedAt,
      food.deletedAt ?? null,
    )
    return foodRow({ ...food, deletedAt: food.deletedAt ?? null })
  }

  function saveSleep(sleep) {
    q.upsertSleep.run(
      sleep.id,
      sleep.code ?? '',
      sleep.dateKey,
      sleep.bedtime,
      sleep.wakeTime,
      num(sleep.quality),
      num(sleep.deepMinutes),
      num(sleep.lightMinutes),
      num(sleep.remMinutes),
      JSON.stringify(Array.isArray(sleep.wakeEvents) ? sleep.wakeEvents : []),
      JSON.stringify(Array.isArray(sleep.stageEvents) ? sleep.stageEvents : []),
      JSON.stringify(Array.isArray(sleep.naps) ? sleep.naps : []),
      num(sleep.wakeCount),
      num(sleep.wakeMinutes),
      sleep.note ?? '',
      num(sleep.createdAt) ?? Date.now(),
      num(sleep.updatedAt) ?? Date.now(),
      num(sleep.deletedAt),
    )
    return sleep
  }

  function saveMeasurement(measurement) {
    const existing = q.measurementStoredDay.get(measurement.dateKey)
    const now = Date.now()
    q.upsertMeasurement.run(
      measurement.dateKey,
      measurement.waistCm,
      measurement.abdomenCm,
      measurement.chestCm,
      measurement.upperArmCm,
      measurement.thighCm,
      measurement.calfCm,
      measurement.neckCm,
      measurement.bodyFatPct,
      measurement.createdAt ?? existing?.createdAt ?? now,
      num(measurement.updatedAt) ?? now,
      num(measurement.deletedAt),
    )
    return measurementRow(q.measurementStoredDay.get(measurement.dateKey))
  }

  function saveTraining(training) {
    q.upsertTraining.run(
      training.id,
      training.code ?? '',
      training.dateKey,
      training.time ?? '',
      training.kind ?? 'other',
      training.title ?? '',
      JSON.stringify(Array.isArray(training.exercises) ? training.exercises : []),
      num(training.durationMin),
      num(training.kcalBurned),
      num(training.feeling),
      training.note ?? '',
      num(training.createdAt) ?? Date.now(),
      num(training.updatedAt) ?? Date.now(),
      num(training.deletedAt),
    )
    return training
  }

  function saveFinance(entry) {
    const next = {
      id: entry.id,
      code: entry.code ?? '',
      dateKey: entry.dateKey,
      time: entry.time ?? '',
      kind: entry.kind === 'income' ? 'income' : 'expense',
      category: entry.category ?? '',
      name: entry.name ?? '',
      // 金额一律收成正数，方向只由 kind 决定
      amount: Math.abs(num(entry.amount) ?? 0),
      photos: Array.isArray(entry.photos)
        ? entry.photos.filter((item) => typeof item === 'string' && item.startsWith('data:image/')).slice(0, 9)
        : typeof entry.photo === 'string' && entry.photo.startsWith('data:image/')
          ? [entry.photo]
          : [],
      note: entry.note ?? '',
      createdAt: num(entry.createdAt) ?? Date.now(),
      updatedAt: num(entry.updatedAt) ?? Date.now(),
      deletedAt: num(entry.deletedAt),
    }
    q.upsertFinance.run(
      next.id,
      next.code,
      next.dateKey,
      next.time,
      next.kind,
      next.category,
      next.name,
      next.amount,
      next.photos.length > 0 ? JSON.stringify(next.photos) : null,
      next.note,
      next.createdAt,
      next.updatedAt,
      next.deletedAt,
    )
    return next
  }

  function saveSchedule(item) {
    const next = {
      id: item.id,
      code: item.code ?? '',
      dateKey: item.dateKey,
      endDate: typeof item.endDate === 'string' ? item.endDate : null,
      time: typeof item.time === 'string' ? item.time : '',
      title: item.title ?? '',
      note: item.note ?? '',
      repeat: ['daily', 'weekly', 'monthly', 'yearly'].includes(item.repeat) ? item.repeat : 'none',
      weeklyDays: JSON.stringify(
        item.repeat === 'weekly' && Array.isArray(item.weeklyDays)
          ? [...new Set(item.weeklyDays.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort(
              (a, b) => a - b,
            )
          : [],
      ),
      monthlyDays: JSON.stringify(item.repeat === 'monthly' ? monthlyDaysFromDb(JSON.stringify(item.monthlyDays ?? [])) : []),
      yearlyDates: JSON.stringify(item.repeat === 'yearly' ? yearlyDatesFromDb(JSON.stringify(item.yearlyDates ?? [])) : []),
      remind: item.remind === true ? 1 : 0,
      doneAt: num(item.doneAt),
      doneDays: JSON.stringify(
        Array.isArray(item.doneDays)
          ? [...new Set(item.doneDays.filter((day) => typeof day === 'string'))].sort().slice(-400)
          : [],
      ),
      checkIns: JSON.stringify(
        scheduleCheckInsFromDb(JSON.stringify(Array.isArray(item.checkIns) ? item.checkIns : []), item.id),
      ),
      createdAt: num(item.createdAt) ?? Date.now(),
      updatedAt: num(item.updatedAt) ?? Date.now(),
      deletedAt: num(item.deletedAt),
    }
    q.upsertSchedule.run(
      next.id,
      next.code,
      next.dateKey,
      next.endDate,
      next.time,
      next.title,
      next.note,
      next.repeat,
      next.weeklyDays,
      next.monthlyDays,
      next.yearlyDates,
      next.remind,
      next.doneAt,
      next.doneDays,
      next.checkIns,
      next.createdAt,
      next.updatedAt,
      next.deletedAt,
    )
    return next
  }

  function insertIntake(intake) {
    const components =
      Array.isArray(intake.components) && intake.components.length > 0
        ? intake.components
        : null
    q.upsertIntake.run(
      intake.id,
      intake.code ?? '',
      intake.dateKey,
      intake.time,
      intake.foodId ?? null,
      intake.name,
      num(intake.grams) ?? 0,
      num(intake.kcal) ?? 0,
      num(intake.protein) ?? 0,
      num(intake.carbs) ?? 0,
      num(intake.fat) ?? 0,
      intake.source ?? 'manual',
      intake.mealId ?? null,
      components ? JSON.stringify(components) : null,
      num(intake.tdeeSnapshot),
      num(intake.targetKcalSnapshot),
      num(intake.proteinTargetSnapshot),
      intake.createdAt,
      intake.updatedAt,
      intake.deletedAt ?? null,
    )
    // 回显直接用入参：components 本来就是数组，不能过 componentsFromDb（那个只吃 JSON 文本）
    return {
      ...intake,
      mealId: intake.mealId ?? null,
      components,
      tdeeSnapshot: num(intake.tdeeSnapshot),
      targetKcalSnapshot: num(intake.targetKcalSnapshot),
      proteinTargetSnapshot: num(intake.proteinTargetSnapshot),
      deletedAt: intake.deletedAt ?? null,
    }
  }

  function saveMeal(meal) {
    const items = Array.isArray(meal.items) ? meal.items : []
    q.upsertMeal.run(
      meal.id,
      meal.name,
      JSON.stringify(items),
      meal.photo ?? null,
      meal.createdAt,
      meal.updatedAt,
      meal.deletedAt ?? null,
    )
    // 同上：items 是数组，mealRow 是给数据库行用的，这里直接回显入参
    return {
      ...meal,
      items,
      photo: meal.photo ?? null,
      deletedAt: meal.deletedAt ?? null,
    }
  }

  /** 合并食物时按克数换算营养，规则和渲染进程的 healthMath 一致 */
  function macrosFor(food, grams) {
    const ratio = Math.max(0, Number(grams) || 0) / 100
    const round1 = (value) => Math.round(value * 10) / 10
    return {
      kcal: Math.round(food.kcal * ratio),
      protein: round1(food.protein * ratio),
      carbs: round1(food.carbs * ratio),
      fat: round1(food.fat * ratio),
    }
  }

  function recalcPart(part, target) {
    return {
      ...part,
      foodId: target.id,
      name: target.name,
      ...macrosFor(target, part.grams),
    }
  }

  function sumParts(parts) {
    const round1 = (value) => Math.round(value * 10) / 10
    return parts.reduce(
      (total, part) => ({
        kcal: total.kcal + part.kcal,
        protein: round1(total.protein + part.protein),
        carbs: round1(total.carbs + part.carbs),
        fat: round1(total.fat + part.fat),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    )
  }

  /**
   * 把 source 并进 target：套餐换索引，摄入换引用并按 target 当前营养重算，
   * source 进回收站。同一套餐 / 同一笔里两份都在时保留两行，只换引用。
   */
  function mergeFoods(sourceId, targetId) {
    if (sourceId === targetId) return { intakes: 0, meals: 0 }
    const source = q.foodById.get(sourceId)
    const target = q.foodById.get(targetId)
    if (!source || !target || source.deletedAt !== null || target.deletedAt !== null) {
      throw new Error('merge: food not found')
    }
    const now = Date.now()
    const meals = q.everyMeal
      .all()
      .map(mealRow)
      .filter((meal) => meal.items.some((item) => item.foodId === sourceId))
    const intakes = q.everyIntake
      .all()
      .map(intakeRow)
      .filter(
        (row) =>
          row.foodId === sourceId ||
          (row.components ?? []).some((part) => part.foodId === sourceId),
      )

    db.exec('BEGIN IMMEDIATE')
    try {
      for (const meal of meals) {
        saveMeal({
          ...meal,
          items: meal.items.map((item) =>
            item.foodId === sourceId ? { ...item, foodId: targetId } : item,
          ),
          updatedAt: now,
        })
      }
      for (const row of intakes) {
        const parts = row.components ?? []
        let next = row
        if (parts.length > 0) {
          const nextParts = parts.map((part) =>
            part.foodId === sourceId ? recalcPart(part, target) : part,
          )
          next = { ...next, components: nextParts, ...sumParts(nextParts), updatedAt: now }
        }
        if (row.foodId === sourceId) {
          next =
            parts.length > 0
              ? { ...next, foodId: targetId, updatedAt: now }
              : {
                  ...next,
                  foodId: targetId,
                  name: target.name,
                  ...macrosFor(target, row.grams),
                  updatedAt: now,
                }
        }
        insertIntake(next)
      }
      q.removeFood.run(now, sourceId)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return { intakes: intakes.length, meals: meals.length }
  }

  /** 保存食物库条目，并按新营养同步所有直接引用或套餐成分快照。 */
  function saveFoodAndSyncIntakes(food) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const current = foodRow(q.healthFoodById.get(food.id))
      if (!current || current.deletedAt !== null) throw new Error('sync food: food not found')

      const nextFood = saveFood(food)
      const rows = q.everyIntake.all().map(intakeRow)
      let count = 0
      for (const row of rows) {
        const next = syncFoodIntakeSnapshot(row, nextFood)
        if (!next) continue
        insertIntake(next)
        count += 1
      }
      db.exec('COMMIT')
      return { intakes: count }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function syncFoodIntakeSnapshot(intake, food) {
    const hasDirectFood = intake.foodId === food.id
    const components = intake.components ?? []
    const hasFoodComponent = components.some((part) => part.foodId === food.id)
    if (!hasDirectFood && !hasFoodComponent) return null

    let next = intake
    if (hasFoodComponent) {
      const nextComponents = components.map((part) =>
        part.foodId === food.id ? recalcPart(part, food) : part,
      )
      next = { ...next, components: nextComponents, ...sumParts(nextComponents) }
    }
    if (hasDirectFood) {
      next = {
        ...next,
        name: food.name,
        ...(components.length === 0 ? macrosFor(food, intake.grams) : {}),
      }
    }
    return { ...next, updatedAt: food.updatedAt }
  }

  /** 整库导出：健康、经济都带上回收站里的行 */
  function exportAll() {
    return {
      entries: q.everyEntry.all().map(entryRow),
      stamps: q.everyStamp.all().map(stampRow),
      days: q.everyDay.all().map(dayRow),
      presets: q.everyPreset.all().map(presetRow),
      profile: profileRow(q.healthProfile.get()) ?? null,
      foods: q.everyFood.all().map(foodRow),
      meals: q.everyMeal.all().map(mealRow),
      intakes: q.everyIntake.all().map(intakeRow),
      sleeps: q.everySleep.all().map(sleepRow),
      measurements: q.everyMeasurement.all().map(measurementRow),
      trainings: q.everyTraining.all().map(trainingRow),
      finance: q.everyFinance.all().map(financeRow),
      schedules: q.everySchedule.all().map(scheduleRow),
    }
  }

  /**
   * 全局搜索，十类记录一起过，回收站里的不算。
   *
   * 规则抄自 `src/core/search/match.ts`（那边是浏览器 / 安卓用的纯函数版）：
   * 关键词为空只回标签列表；以 `#` 开头只按标签精确匹配；其余按各组的文本字段
   * 做子串匹配，忽略大小写。`categoryIds` 是调用方翻译好的收支分类 id，
   * 主进程拿不到文案表，所以只按 id 精确比对。
   * 两边跑偏由 `src/core/db/desktopSearch.test.ts` 盯住。
   */
  function searchRecords(keyword, categoryIds) {
    const live = (rows) => rows.filter((row) => row.deletedAt === null)
    const entries = live(q.briefEntries.all().map(entryBriefRow))
    const stamps = live(q.briefStamps.all().map(stampBriefRow))
    const finance = live(q.composeFinanceBriefs.all().map(financeBriefRow))
    const sleeps = live(q.everySleep.all().map(sleepRow))
    const intakes = live(q.everyIntake.all().map(intakeRow))
    const trainings = live(q.everyTraining.all().map(trainingRow))
    const schedules = live(q.everySchedule.all().map(scheduleRow))
    const foods = live(q.healthFoodBriefs.all().map(foodBriefRow))
    const meals = live(q.healthMealBriefs.all().map(mealBriefRow))
    const presets = live(q.everyPreset.all().map(presetRow))

    const tags = collectTags([
      ...entries.map((row) => row.tags || []),
      ...stamps.map((row) => row.tags || []),
    ])
    const empty = {
      entries: [],
      stamps: [],
      finance: [],
      sleeps: [],
      intakes: [],
      trainings: [],
      schedules: [],
      foods: [],
      meals: [],
      presets: [],
      tags,
    }
    const raw = String(keyword ?? '').trim()
    if (raw === '') return empty
    const needle = raw.toLowerCase()
    const byTag = raw.startsWith('#')
    const tagNeedle = byTag ? needle.slice(1).trim() : needle
    if (byTag && tagNeedle === '') return empty
    const ids = Array.isArray(categoryIds) ? categoryIds.map(String) : []
    const text = (value) => String(value ?? '').toLowerCase()
    const tagsHit = (rowTags) => {
      const list = rowTags || []
      return byTag
        ? list.some((tag) => String(tag).toLowerCase() === tagNeedle)
        : list.some((tag) => String(tag).toLowerCase().includes(needle))
    }
    const hit = (texts, rowTags) => {
      if (byTag) return tagsHit(rowTags)
      return texts.some((value) => text(value).includes(needle)) || tagsHit(rowTags)
    }
    const desc = (a, b) => b.dateKey.localeCompare(a.dateKey)
    const byTimeDesc = (a, b) => String(b.time ?? '').localeCompare(String(a.time ?? ''))
    const byCreatedDesc = (a, b) => b.createdAt - a.createdAt
    const byName = (a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'zh')
    return {
      tags,
      entries: entries
        .filter((row) => hit([row.content], row.tags))
        .sort((a, b) => desc(a, b) || byCreatedDesc(a, b)),
      stamps: stamps
        .filter((row) => hit([row.content], row.tags))
        .sort((a, b) => desc(a, b) || byTimeDesc(a, b) || byCreatedDesc(a, b)),
      finance: finance
        .filter(
          (row) => hit([row.name, row.note]) || (!byTag && ids.includes(String(row.category ?? ''))),
        )
        .sort((a, b) => desc(a, b) || byTimeDesc(a, b) || byCreatedDesc(a, b)),
      sleeps: sleeps.filter((row) => hit([row.note])).sort(desc),
      intakes: intakes
        .filter((row) =>
          hit([row.name, ...(row.components || []).map((part) => part.name)]),
        )
        .sort((a, b) => desc(a, b) || byTimeDesc(a, b) || byCreatedDesc(a, b)),
      trainings: trainings
        .filter((row) => {
          const exercises = row.exercises || []
          return hit([
            row.title,
            row.note,
            ...exercises.map((exercise) => exercise.name),
            ...exercises.map((exercise) => exercise.note),
          ])
        })
        .sort((a, b) => desc(a, b) || byTimeDesc(a, b) || byCreatedDesc(a, b)),
      schedules: schedules
        .filter((row) => hit([row.title, row.note]))
        .sort((a, b) => desc(a, b) || byTimeDesc(a, b) || byCreatedDesc(a, b)),
      foods: foods.filter((row) => hit([row.name])).sort(byName),
      meals: meals.filter((row) => hit([row.name])).sort(byName),
      presets: presets.filter((row) => hit([row.name])).sort(byName),
    }
  }

  /**
   * 分块导入：只写传进来的块，三块在一个事务里。
   * 覆盖数按导入前这个 id（或这一天）在不在库里算。
   * replace 为 true 时先清空本次涉及的块，再写回（快照替换）。
   */
  function writeSections(data, replace = false, cloudApply = null) {
    const diary = data && typeof data === 'object' ? data.diary : null
    const schedule = data && typeof data === 'object' ? data.schedule : null
    const health = data && typeof data === 'object' ? data.health : null
    const training = data && typeof data === 'object' ? data.training : null
    const finance = data && typeof data === 'object' ? data.finance : null

    const entries = Array.isArray(diary && diary.entries) ? diary.entries : []
    const stamps = Array.isArray(diary && diary.stamps) ? diary.stamps : []
    const days = Array.isArray(diary && diary.days) ? diary.days : []
    const presets = Array.isArray(diary && diary.presets) ? diary.presets : []
    const hasSchedules = Boolean(schedule) || Boolean(diary && Array.isArray(diary.schedules))
    const schedules = Array.isArray(schedule && schedule.items)
      ? schedule.items
      : Array.isArray(diary && diary.schedules)
        ? diary.schedules
        : []
    const foods = Array.isArray(health && health.foods) ? health.foods : []
    const meals = Array.isArray(health && health.meals) ? health.meals : []
    const intakes = Array.isArray(health && health.intakes) ? health.intakes : []
    const sleeps = Array.isArray(health && health.sleeps) ? health.sleeps : []
    const measurements = Array.isArray(health && health.measurements) ? health.measurements : []
    const hasTrainings = Boolean(training) || Boolean(health && Array.isArray(health.trainings))
    const trainings = Array.isArray(training && training.entries)
      ? training.entries
      : Array.isArray(health && health.trainings)
        ? health.trainings
        : []
    const finances = Array.isArray(finance && finance.entries) ? finance.entries : []
    const profile = health && health.profile ? health.profile : null

    const oldEntries = replace ? new Set() : new Set(q.allEntryIds.all().map((row) => row.id))
    const oldStamps = replace ? new Set() : new Set(q.allStampIds.all().map((row) => row.id))
    const oldDays = replace ? new Set() : new Set(q.allDayKeys.all().map((row) => row.dateKey))
    const oldPresets = replace ? new Set() : new Set(q.allPresetIds.all().map((row) => row.id))
    const oldSchedules = replace ? new Set() : new Set(q.allScheduleIds.all().map((row) => row.id))
    const oldFoods = replace ? new Set() : new Set(q.allFoodIds.all().map((row) => row.id))
    const oldMeals = replace ? new Set() : new Set(q.allMealIds.all().map((row) => row.id))
    const oldIntakes = replace ? new Set() : new Set(q.allIntakeIds.all().map((row) => row.id))
    const oldSleeps = replace ? new Set() : new Set(q.allSleepIds.all().map((row) => row.id))
    const oldMeasurements = replace
      ? new Set()
      : new Set(q.everyMeasurement.all().map((row) => row.dateKey))
    const oldTrainings = replace ? new Set() : new Set(q.allTrainingIds.all().map((row) => row.id))
    const oldFinance = replace ? new Set() : new Set(q.allFinanceIds.all().map((row) => row.id))
    const hadProfile = replace ? false : Boolean(q.healthProfile.get())

    db.exec('BEGIN IMMEDIATE')
    try {
      if (replace) {
        if (diary) {
          db.exec('DELETE FROM diaryEntries')
          db.exec('DELETE FROM diaryStamps')
          db.exec('DELETE FROM diaryDays')
          db.exec('DELETE FROM diaryPresets')
        }
        if (hasSchedules) db.exec('DELETE FROM schedules')
        if (health) {
          db.exec('DELETE FROM healthProfile')
          db.exec('DELETE FROM healthFoods')
          db.exec('DELETE FROM healthMeals')
          db.exec('DELETE FROM healthIntakes')
          db.exec('DELETE FROM healthSleeps')
          db.exec('DELETE FROM healthMeasurements')
        }
        if (hasTrainings) db.exec('DELETE FROM healthTrainings')
        if (finance) db.exec('DELETE FROM financeEntries')
      }
      if (diary) {
        for (const entry of entries) {
          q.upsertEntry.run(
            entry.id,
            entry.code,
            entry.dateKey,
            entry.createdAt,
            entry.updatedAt,
            entry.content ?? '',
            imagesText(entry.images),
            JSON.stringify(cleanTags(entry.tags)),
            entry.deletedAt ?? null,
          )
        }
        for (const stamp of stamps) {
          q.upsertStamp.run(
            stamp.id,
            stamp.code ?? '',
            stamp.dateKey,
            stamp.time,
            stamp.content ?? '',
            imagesText(stamp.images),
            JSON.stringify(cleanTags(stamp.tags)),
            stamp.createdAt,
            stamp.updatedAt,
            stamp.deletedAt ?? null,
          )
        }
        for (const day of days) {
          q.upsertDay.run(day.dateKey, day.weather ?? null, day.updatedAt)
        }
        for (const preset of presets) savePreset(preset)
      }
      if (hasSchedules) {
        for (const item of schedules) saveSchedule(item)
      }
      if (health) {
        // 先档案，再食物、套餐、摄入：套餐引用食物，摄入引用套餐，顺序不能反
        if (profile) saveProfile(profile)
        for (const food of foods) saveFood(food)
        for (const meal of meals) saveMeal(meal)
        for (const intake of intakes) insertIntake(intake)
        for (const sleep of sleeps) saveSleep(sleep)
        for (const measurement of measurements) saveMeasurement(measurement)
      }
      if (hasTrainings) {
        for (const item of trainings) saveTraining(item)
      }
      if (finance) {
        for (const item of finances) {
          q.upsertFinance.run(
            item.id,
            item.code ?? '',
            item.dateKey,
            item.time ?? '00:00:00',
            item.kind === 'income' ? 'income' : 'expense',
            item.category ?? '',
            item.name ?? '',
            Math.abs(num(item.amount) ?? 0),
            financePhotosToDb(item),
            item.note ?? '',
            item.createdAt,
            item.updatedAt,
            item.deletedAt ?? null,
          )
        }
      }
      if (cloudApply) {
        const deleteTargets = {
          diaryEntry: ['diaryEntries', 'id'],
          diaryDay: ['diaryDays', 'dateKey'],
          diaryStamp: ['diaryStamps', 'id'],
          diaryPreset: ['diaryPresets', 'id'],
          healthProfile: ['healthProfile', 'id'],
          healthFood: ['healthFoods', 'id'],
          healthIntake: ['healthIntakes', 'id'],
          healthMeal: ['healthMeals', 'id'],
          healthSleep: ['healthSleeps', 'id'],
          healthTraining: ['healthTrainings', 'id'],
          healthMeasurement: ['healthMeasurements', 'dateKey'],
          financeEntry: ['financeEntries', 'id'],
          schedule: ['schedules', 'id'],
        }
        const remove = new Map()
        for (const item of cloudApply.deletes) {
          if (!item || typeof item.entityId !== 'string' || item.entityId.length === 0) {
            throw new Error('invalid cloud sync delete')
          }
          const target = deleteTargets[item.entityType]
          if (!target) throw new Error('invalid cloud sync entity type')
          const [table] = target
          if (!remove.has(table)) remove.set(table, [])
          remove.get(table).push(item.entityId)
        }
        for (const [table, ids] of remove) {
          const target = Object.values(deleteTargets).find(([name]) => name === table)
          const column = target[1]
          const statement = db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`)
          for (const id of ids) statement.run(id)
        }
        const clearOutbox = db.prepare('DELETE FROM cloudOutbox WHERE key = ?')
        if (cloudApply.clearAll) {
          db.exec('DELETE FROM cloudOutbox')
        } else {
          for (const key of new Set(cloudApply.outboxKeysToClear)) {
            if (typeof key !== 'string' || key.length === 0 || key.length > 512) {
              throw new Error('invalid cloud sync outbox key')
            }
            clearOutbox.run(key)
          }
        }
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }

    return {
      entries: { total: entries.length, overwritten: entries.filter((item) => oldEntries.has(item.id)).length },
      stamps: { total: stamps.length, overwritten: stamps.filter((item) => oldStamps.has(item.id)).length },
      days: { total: days.length, overwritten: days.filter((item) => oldDays.has(item.dateKey)).length },
      presets: { total: presets.length, overwritten: presets.filter((item) => oldPresets.has(item.id)).length },
      profile: { total: profile ? 1 : 0, overwritten: profile && hadProfile ? 1 : 0 },
      foods: { total: foods.length, overwritten: foods.filter((item) => oldFoods.has(item.id)).length },
      meals: { total: meals.length, overwritten: meals.filter((item) => oldMeals.has(item.id)).length },
      intakes: { total: intakes.length, overwritten: intakes.filter((item) => oldIntakes.has(item.id)).length },
      sleeps: { total: sleeps.length, overwritten: sleeps.filter((item) => oldSleeps.has(item.id)).length },
      measurements: { total: measurements.length, overwritten: measurements.filter((item) => oldMeasurements.has(item.dateKey)).length },
      trainings: { total: trainings.length, overwritten: trainings.filter((item) => oldTrainings.has(item.id)).length },
      finance: { total: finances.length, overwritten: finances.filter((item) => oldFinance.has(item.id)).length },
      schedules: { total: schedules.length, overwritten: schedules.filter((item) => oldSchedules.has(item.id)).length },
    }
  }

  /** ids 为空时直接返回 0：SQLite 的 IN () 是语法错误 */
  function modifyEntries(ids, setClause, values) {
    if (!Array.isArray(ids) || ids.length === 0) return 0
    const sql = `UPDATE diaryEntries SET ${setClause} WHERE id IN (${marks(ids.length)})`
    return Number(db.prepare(sql).run(...values, ...ids).changes)
  }

  function modifyStamps(ids, setClause, values) {
    if (!Array.isArray(ids) || ids.length === 0) return 0
    const sql = `UPDATE diaryStamps SET ${setClause} WHERE id IN (${marks(ids.length)})`
    return Number(db.prepare(sql).run(...values, ...ids).changes)
  }

  /** 健康三张表的批量软删 / 恢复；表名只由本文件传入 */
  function modifyHealthRows(table, ids, setClause, values) {
    if (!Array.isArray(ids) || ids.length === 0) return 0
    const sql = `UPDATE ${table} SET ${setClause} WHERE id IN (${marks(ids.length)})`
    return Number(db.prepare(sql).run(...values, ...ids).changes)
  }

  /** 一键清空整块：一个事务里删完，失败回滚；表名只由本文件传入 */
  function runClear(tables) {
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const table of tables) db.exec(`DELETE FROM ${table}`)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  /** 安全清空整块：统一软删进回收站，只动还没进回收站的记录 */
  function runTrash(tables) {
    const now = Date.now()
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const table of tables) {
        db.prepare(`UPDATE ${table} SET deletedAt = ? WHERE deletedAt IS NULL`).run(now)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function updateStamp(id, patch) {
    const sets = ['updatedAt = ?']
    const values = [Date.now()]
    // Whitelist fields accepted from the renderer.
    if (typeof patch?.dateKey === 'string') {
      sets.push('dateKey = ?')
      values.push(patch.dateKey)
    }
    if (typeof patch?.time === 'string') {
      sets.push('time = ?')
      values.push(patch.time)
    }
    if (typeof patch?.content === 'string') {
      sets.push('content = ?')
      values.push(patch.content)
    }
    if (Array.isArray(patch?.images)) {
      sets.push('images = ?')
      values.push(imagesText(patch.images))
    }
    values.push(id)
    db.prepare(`UPDATE diaryStamps SET ${sets.join(', ')} WHERE id = ?`).run(...values)
  }

  const METHODS = {
    // ─────────── 日记 ───────────
    entriesOfDay: (dateKey) => q.entriesOfDay.all(dateKey).map(entryRow),
    briefEntriesOfDay: (dateKey) => q.briefEntriesOfDay.all(dateKey).map(entryBriefRow),
    entryByCode: (code) => entryRow(q.entryByCode.get(code)),
    insertEntry,
    updateContent: (id, content, images, dateKey) => {
      q.updateContent.run(String(content ?? ''), imagesText(images), typeof dateKey === 'string' ? dateKey : null, Date.now(), id)
    },
    pendingCloudChanges: (limit) => {
      const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)))
      return q.pendingCloudChanges.all(safeLimit).map((marker) => {
        const reader = cloudRecordReaders[marker.entityType]
        const row = marker.operation === 'delete' || !reader ? null : reader[0].get(marker.entityId)
        return {
          marker,
          record: row ? reader[1](row) : null,
        }
      })
    },
    pendingCloudEntryChanges: (limit) => {
      const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)))
      return q.pendingCloudEntryChanges.all(safeLimit).map((row) => ({
        marker: {
          key: row.outboxKey,
          entityType: row.entityType,
          entityId: row.entityId,
          changeId: row.changeId,
          changedAt: row.changedAt,
          operation: row.operation,
        },
        record: row.id == null ? null : entryRow(row),
      }))
    },
    acknowledgeCloudChange: (key, changeId) =>
      Number(q.acknowledgeCloudChange.run(String(key), String(changeId)).changes) > 0,
    getCloudSyncState: (key) => q.getCloudSyncState.get(String(key))?.value ?? null,
    setCloudSyncState: (key, value) => {
      q.setCloudSyncState.run(String(key), String(value), Date.now())
    },
    deleteCloudSyncState: (key) => {
      q.deleteCloudSyncState.run(String(key))
    },
    removeEntry: (id) => {
      q.removeEntry.run(Date.now(), id)
    },
    setEntryTags: (id, tags) => {
      q.setEntryTags.run(JSON.stringify(cleanTags(tags)), Date.now(), id)
    },
    removeEntries: (ids) => modifyEntries(ids, 'deletedAt = ?', [Date.now()]),
    restoreEntry: (id) => {
      q.restoreEntry.run(id)
    },
    restoreEntries: (ids) => modifyEntries(ids, 'deletedAt = NULL', []),
    moveEntries: (ids, dateKey) =>
      modifyEntries(ids, 'dateKey = ?, updatedAt = ?', [dateKey, Date.now()]),

    // ─────────── 某天的信息 ───────────
    dayInfo: (dateKey) => dayRow(q.dayInfo.get(dateKey)),
    setWeather: (dateKey, weather) => {
      q.upsertDay.run(dateKey, weather ?? null, Date.now())
    },

    // ─────────── 随记 ───────────
    stampsOfDay: (dateKey) => q.stampsOfDay.all(dateKey).map(stampRow),
    briefStampsOfDay: (dateKey) => q.briefStampsOfDay.all(dateKey).map(stampBriefRow),
    stampById: (id) => stampRow(q.stampById.get(id)),
    insertStamp,
    updateStamp,
    removeStamp: (id) => {
      q.removeStamp.run(Date.now(), id)
    },
    setStampTags: (id, tags) => {
      q.setStampTags.run(JSON.stringify(cleanTags(tags)), Date.now(), id)
    },
    restoreStamp: (id) => {
      q.restoreStamp.run(id)
    },
    removeStamps: (ids) => modifyStamps(ids, 'deletedAt = ?', [Date.now()]),
    restoreStamps: (ids) => modifyStamps(ids, 'deletedAt = NULL', []),
    moveStamps: (ids, dateKey) =>
      modifyStamps(ids, 'dateKey = ?, updatedAt = ?', [dateKey, Date.now()]),

    // ─────────── 预设库 ───────────
    diaryPresets: () => q.diaryPresets.all().map(presetRow),
    trashedDiaryPresets: () => q.trashedPresets.all().map(presetRow),
    saveDiaryPreset: (preset) => savePreset(preset),
    removeDiaryPreset: (id) => {
      q.removePreset.run(Date.now(), id)
    },
    removeDiaryPresets: (ids) =>
      modifyHealthRows('diaryPresets', ids, 'deletedAt = ?', [Date.now()]),
    restoreDiaryPreset: (id) => {
      q.restorePreset.run(id)
    },
    restoreDiaryPresets: (ids) => modifyHealthRows('diaryPresets', ids, 'deletedAt = NULL', []),
    purgeDiaryPreset: (id) => {
      q.purgePreset.run(id)
    },
    purgeTrashedDiaryPresets: () => {
      q.purgeTrashedPresets.run()
    },

    // ─────────── 回收站 ───────────
    trashedEntries: () => q.trashedEntries.all().map(entryRow),
    trashedStamps: () => q.trashedStamps.all().map(stampRow),
    purgeEntry: (id) => {
      q.purgeEntry.run(id)
    },
    purgeStamp: (id) => {
      q.purgeStamp.run(id)
    },
    purgeEntries: (ids) => {
      if (!Array.isArray(ids) || ids.length === 0) return 0
      const result = db
        .prepare(`DELETE FROM diaryEntries WHERE id IN (${marks(ids.length)})`)
        .run(...ids)
      return Number(result.changes)
    },
    purgeStamps: (ids) => {
      if (!Array.isArray(ids) || ids.length === 0) return 0
      const result = db
        .prepare(`DELETE FROM diaryStamps WHERE id IN (${marks(ids.length)})`)
        .run(...ids)
      return Number(result.changes)
    },
    purgeTrashedEntries: () => {
      const result = db.prepare('DELETE FROM diaryEntries WHERE deletedAt IS NOT NULL').run()
      return Number(result.changes)
    },
    purgeTrashedStamps: () => {
      const result = db.prepare('DELETE FROM diaryStamps WHERE deletedAt IS NOT NULL').run()
      return Number(result.changes)
    },

    // ─────────── 备份 ───────────
    everyEntry: () => q.everyEntry.all().map(entryRow),
    everyStamp: () => q.everyStamp.all().map(stampRow),
    briefEntries: () => q.briefEntries.all().map(entryBriefRow),
    briefStamps: () => q.briefStamps.all().map(stampBriefRow),
    diaryComposeData: () => ({
      entries: q.briefEntries.all().map(entryBriefRow),
      stamps: q.briefStamps.all().map(stampBriefRow),
      days: q.everyDay.all().map(dayRow),
      intakes: q.everyIntake.all().map(intakeRow),
      sleeps: q.everySleep.all().map(sleepRow),
      finance: q.composeFinanceBriefs.all().map(financeBriefRow),
    }),
    assistantData: () => ({
      entries: q.briefEntries.all().map(entryBriefRow),
      stamps: q.briefStamps.all().map(stampBriefRow),
      days: q.everyDay.all().map(dayRow),
      presets: q.everyPreset.all().map(presetRow),
      profile: profileRow(q.healthProfile.get()) ?? null,
      foods: q.everyFoodBrief.all().map(foodBriefRow),
      meals: q.everyMealBrief.all().map(mealBriefRow),
      intakes: q.everyIntake.all().map(intakeRow),
      sleeps: q.everySleep.all().map(sleepRow),
      measurements: q.everyMeasurement.all().map(measurementRow),
      trainings: q.everyTraining.all().map(trainingRow),
      finance: q.composeFinanceBriefs.all().map(financeBriefRow),
      schedules: q.everySchedule.all().map(scheduleRow),
    }),
    everyDay: () => q.everyDay.all().map(dayRow),
    totals: () => ({
      entries: Number(q.countEntries.get().n),
      stamps: Number(q.countStamps.get().n),
      days: Number(q.countDays.get().n),
      presets: Number(q.countPresets.get().n),
      schedules: Number(q.countSchedules.get().n),
      foods: Number(q.countFoods.get().n),
      meals: Number(q.countMeals.get().n),
      intakes: Number(q.countIntakes.get().n),
      sleeps: Number(q.countSleeps.get().n),
      measurements: Number(q.countMeasurements.get().n),
      trainings: Number(q.countTrainings.get().n),
      weights: (profileRow(q.healthProfile.get())?.weighIns ?? []).length,
      finance: Number(q.countFinance.get().n),
    }),
    exportAllData: () => exportAll(),
    searchRecords: (keyword, categoryIds) => searchRecords(keyword, categoryIds),
    activityBetween: (from, to) => {
      const map = new Map()
      const bump = (dateKey, field, times = 1) => {
        let row = map.get(dateKey)
        if (!row) {
          row = {
            dateKey,
            entries: 0,
            stamps: 0,
            intakes: 0,
            sleeps: 0,
            trainings: 0,
            finance: 0,
            weighIns: 0,
          }
          map.set(dateKey, row)
        }
        row[field] += times
      }
      for (const row of q.activityEntries.all(from, to)) {
        bump(row.dateKey, 'entries', Number(row.n))
      }
      for (const row of q.activityStamps.all(from, to)) {
        bump(row.dateKey, 'stamps', Number(row.n))
      }
      for (const row of q.activityIntakes.all(from, to)) {
        bump(row.dateKey, 'intakes', Number(row.n))
      }
      for (const row of q.activitySleeps.all(from, to)) {
        bump(row.dateKey, 'sleeps', Number(row.n))
      }
      for (const row of q.activityTrainings.all(from, to)) {
        bump(row.dateKey, 'trainings', Number(row.n))
      }
      for (const row of q.activityFinance.all(from, to)) {
        bump(row.dateKey, 'finance', Number(row.n))
      }
      // 称重历史在身体档案的 JSON 里，没有单独的表
      const profile = profileRow(q.healthProfile.get())
      for (const item of profile?.weighIns ?? []) {
        if (item.dateKey >= from && item.dateKey <= to) bump(item.dateKey, 'weighIns')
      }
      return [...map.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    },
    importSections: (data) => writeSections(data),
    applyCloudSyncChanges: (data, deletes, outboxKeysToClear) => writeSections(data, false, {
      deletes: Array.isArray(deletes) ? deletes : [],
      outboxKeysToClear: Array.isArray(outboxKeysToClear) ? outboxKeysToClear : [],
    }),
    replaceCloudSyncSections: (data) => writeSections(data, true, {
      deletes: [], outboxKeysToClear: [], clearAll: true,
    }),
    replaceSections: (data) => writeSections(data, true),
    importBackup: (data) => writeSections({ diary: data }),
    clearDiaryData: () =>
      runClear(['diaryEntries', 'diaryStamps', 'diaryDays', 'diaryPresets', 'schedules']),
    clearHealthData: () =>
      runClear([
        'healthProfile',
        'healthFoods',
        'healthMeals',
        'healthIntakes',
        'healthSleeps',
        'healthMeasurements',
        'healthTrainings',
      ]),
    clearFinanceData: () => runClear(['financeEntries']),
    trashDiaryData: () =>
      runTrash(['diaryEntries', 'diaryStamps', 'diaryPresets', 'schedules']),
    trashHealthData: () =>
      runTrash(['healthFoods', 'healthMeals', 'healthIntakes', 'healthSleeps', 'healthMeasurements', 'healthTrainings']),
    trashFinanceData: () => runTrash(['financeEntries']),

    // ─────────── 健康 ───────────
    healthProfile: () => profileRow(q.healthProfile.get()),
    saveHealthProfile: (profile, expectedUpdatedAt) => {
      if (expectedUpdatedAt === undefined) return saveProfile(profile)
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = q.healthProfile.get()?.updatedAt === expectedUpdatedAt ? saveProfile(profile) : undefined
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    deleteHealthProfile: () => db.prepare("DELETE FROM healthProfile WHERE id = 'me'").run(),
    healthFoods: () => q.healthFoods.all().map(foodRow),
    healthFoodBriefs: () => q.healthFoodBriefs.all().map(foodBriefRow),
    healthFoodById: (id) => foodRow(q.healthFoodById.get(id)),
    healthFoodPhoto: (id) => {
      const row = q.healthFoodPhoto.get(id)
      return row && row.deletedAt === null && typeof row.photo === 'string' ? row.photo : null
    },
    saveHealthFood: (food) => saveFood(food),
    saveHealthFoodAndSyncIntakes: (food) => saveFoodAndSyncIntakes(food),
    mergeHealthFoods: (sourceId, targetId) => mergeFoods(sourceId, targetId),
    removeHealthFood: (id) => {
      q.removeFood.run(Date.now(), id)
    },
    removeHealthFoods: (ids) =>
      modifyHealthRows('healthFoods', ids, 'deletedAt = ?', [Date.now()]),
    trashedHealthFoods: () => q.trashedFoods.all().map(foodRow),
    restoreHealthFood: (id) => {
      q.restoreFood.run(id)
    },
    restoreHealthFoods: (ids) => modifyHealthRows('healthFoods', ids, 'deletedAt = NULL', []),
    purgeHealthFood: (id) => {
      q.purgeFood.run(id)
    },
    purgeTrashedHealthFoods: () => {
      q.purgeTrashedFoods.run()
    },
    intakesOfDay: (dateKey) => q.intakesOfDay.all(dateKey).map(intakeRow),
    intakesBetween: (from, to) => q.intakesBetween.all(from, to).map(intakeRow),
    intakeDays: () => q.intakeDays.all().map((row) => row.dateKey),
    insertIntake(intake, expectedUpdatedAt) {
      if (expectedUpdatedAt === undefined) return insertIntake(intake)
      db.exec('BEGIN IMMEDIATE')
      try {
        const current = db.prepare('SELECT updatedAt FROM healthIntakes WHERE id = ? AND deletedAt IS NULL').get(intake.id)
        if (current?.updatedAt !== expectedUpdatedAt) throw new Error('STALE_INTAKE')
        const saved = insertIntake(intake)
        db.exec('COMMIT')
        return saved
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    removeIntake: (id) => {
      q.removeIntake.run(Date.now(), id)
    },
    removeIntakes: (ids) =>
      modifyHealthRows('healthIntakes', ids, 'deletedAt = ?', [Date.now()]),
    restoreIntake: (id) => {
      q.restoreIntake.run(id)
    },
    restoreIntakes: (ids) => modifyHealthRows('healthIntakes', ids, 'deletedAt = NULL', []),
    trashedIntakes: () => q.trashedIntakes.all().map(intakeRow),
    purgeIntake: (id) => {
      q.purgeIntake.run(id)
    },
    purgeTrashedIntakes: () => {
      q.purgeTrashedIntakes.run()
    },
    sleepOfDay: (dateKey) => sleepRow(q.sleepOfDay.get(dateKey)),
    sleepsBetween: (from, to) => q.sleepsBetween.all(from, to).map(sleepRow),
    measurementsBetween: (from, to) => q.measurementsBetween.all(from, to).map(measurementRow),
    measurementOfDay: (dateKey) => measurementRow(q.measurementOfDay.get(dateKey)),
    saveHealthMeasurement: (measurement) => saveMeasurement(measurement),
    financeOfMonth: (monthKey) => q.financeOfMonth.all(`${monthKey}%`).map(financeRow),
    financeBriefsOfMonth: (monthKey) =>
      q.financeBriefsOfMonth.all(`${monthKey}%`).map(financeBriefRow),
    financeById: (id) => financeRow(q.financeById.get(id)),
    financePhotos: (id) => {
      const row = q.financePhoto.get(id)
      return row && row.deletedAt === null ? financePhotosFromDb(row.photo) : []
    },
    financeDays: () => q.financeDays.all().map((row) => row.dateKey),
    addFinance: (entry) => saveFinance(entry),
    saveFinance: (entry) => saveFinance(entry),
    removeFinance: (id) => {
      q.removeFinance.run(Date.now(), id)
    },
    removeFinances: (ids) =>
      modifyHealthRows('financeEntries', ids, 'deletedAt = ?', [Date.now()]),
    restoreFinance: (id) => {
      q.restoreFinance.run(id)
    },
    restoreFinances: (ids) =>
      modifyHealthRows('financeEntries', ids, 'deletedAt = NULL', []),
    trashedFinance: () => q.trashedFinance.all().map(financeRow),
    purgeFinance: (id) => {
      q.purgeFinance.run(id)
    },
    purgeTrashedFinance: () => {
      q.purgeTrashedFinance.run()
    },
    sleepDays: () => q.sleepDays.all().map((row) => row.dateKey),
    saveHealthSleep: (sleep, expected) => {
      if (expected === undefined) return saveSleep(sleep)
      db.exec('BEGIN IMMEDIATE')
      try {
        const source = expected && q.sleepOfDay.get(expected.dateKey)
        const occupied = db.prepare('SELECT 1 FROM healthSleeps WHERE dateKey = ? AND deletedAt IS NULL AND id <> ?').get(sleep.dateKey, sleep.id)
        const valid = !occupied && (expected === null || (source?.id === sleep.id && source.updatedAt === expected.updatedAt))
        const result = valid ? saveSleep(sleep) : undefined
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    removeHealthSleep: (id) => {
      q.removeSleep.run(Date.now(), id)
    },
    restoreHealthSleep: (id) => {
      q.restoreSleep.run(id)
    },
    trashedHealthSleeps: () => q.trashedSleeps.all().map(sleepRow),
    purgeHealthSleep: (id) => {
      q.purgeSleep.run(id)
    },
    purgeTrashedHealthSleeps: () => {
      q.purgeTrashedSleeps.run()
    },
    trainingOfDay: (dateKey) => q.trainingOfDay.all(dateKey).map(trainingRow),
    trainingsBetween: (from, to) => q.trainingsBetween.all(from, to).map(trainingRow),
    trainingDays: () => q.trainingDays.all().map((row) => row.dateKey),
    latestTraining: () => trainingRow(q.latestTraining.get()),
    saveHealthTraining: (training, expectedUpdatedAt) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const row = q.trainingRevision.get(training.id)
        if (expectedUpdatedAt != null && (!row || row.deletedAt !== null || row.updatedAt !== expectedUpdatedAt)) {
          throw new Error('STALE_TRAINING')
        }
        const saved = saveTraining({ ...training, updatedAt: Math.max(Date.now(), (row?.updatedAt ?? 0) + 1) })
        db.exec('COMMIT')
        return saved
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    removeHealthTraining: (id) => {
      q.removeTraining.run(Date.now(), id)
    },
    restoreHealthTraining: (id) => {
      q.restoreTraining.run(id)
    },
    trashedHealthTrainings: () => q.trashedTrainings.all().map(trainingRow),
    purgeHealthTraining: (id) => {
      q.purgeTraining.run(id)
    },
    purgeTrashedHealthTrainings: () => {
      q.purgeTrashedTrainings.run()
    },
    healthMeals: () => q.healthMeals.all().map(mealRow),
    healthMealBriefs: () => q.healthMealBriefs.all().map(mealBriefRow),
    healthMealById: (id) => mealRow(q.healthMealById.get(id)),
    healthMealPhoto: (id) => {
      const row = q.healthMealPhoto.get(id)
      if (!row || row.deletedAt !== null) return null
      if (typeof row.photo === 'string' && row.photo !== '') return row.photo
      for (const item of mealItemsFromDb(row.items)) {
        const food = q.healthFoodPhoto.get(item.foodId)
        if (food && food.deletedAt === null && typeof food.photo === 'string' && food.photo !== '') {
          return food.photo
        }
      }
      return null
    },
    saveHealthMeal: (meal) => saveMeal(meal),
    removeHealthMeal: (id) => {
      q.removeMeal.run(Date.now(), id)
    },
    removeHealthMeals: (ids) =>
      modifyHealthRows('healthMeals', ids, 'deletedAt = ?', [Date.now()]),
    trashedHealthMeals: () => q.trashedMeals.all().map(mealRow),
    restoreHealthMeal: (id) => {
      q.restoreMeal.run(id)
    },
    restoreHealthMeals: (ids) => modifyHealthRows('healthMeals', ids, 'deletedAt = NULL', []),
    purgeHealthMeal: (id) => {
      q.purgeMeal.run(id)
    },
    purgeTrashedHealthMeals: () => {
      q.purgeTrashedMeals.run()
    },

    // ─────────── 日程 / 定期任务 ───────────
    schedules: () => q.schedules.all().map(scheduleRow),
    trashedSchedules: () => q.trashedSchedules.all().map(scheduleRow),
    saveSchedule: (item, expectedUpdatedAt) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const row = db.prepare('SELECT updatedAt, deletedAt FROM schedules WHERE id = ?').get(item.id)
        if (expectedUpdatedAt != null && (!row || row.deletedAt !== null || row.updatedAt !== expectedUpdatedAt)) {
          throw new Error('STALE_SCHEDULE')
        }
        const saved = saveSchedule({ ...item, updatedAt: Math.max(Date.now(), (row?.updatedAt ?? 0) + 1) })
        db.exec('COMMIT')
        return saved.updatedAt
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    removeSchedule: (id) => {
      q.removeSchedule.run(Date.now(), id)
    },
    restoreSchedule: (id) => {
      q.restoreSchedule.run(id)
    },
    purgeSchedule: (id) => {
      q.purgeSchedule.run(id)
    },
    purgeTrashedSchedules: () => {
      q.purgeTrashedSchedules.run()
    },
  }

  return {
    file,
    /** 渲染进程的唯一入口；方法名必须是 METHODS 自己的键 */
    call(method, args) {
      if (typeof method !== 'string' || !Object.prototype.hasOwnProperty.call(METHODS, method)) {
        throw new Error(`unknown database method: ${String(method)}`)
      }
      return METHODS[method](...(Array.isArray(args) ? args : []))
    },
    close() {
      db.close()
    },
  }
}

module.exports = { createDatabase }
