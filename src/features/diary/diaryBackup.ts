/**
 * 全量备份文件的形状与校验。
 *
 * 为什么单独定一个形状，而不是复用日记页那份「导出选中」的 JSON：
 *   - 备份必须带上天气（diaryDays）。日记页那份是按天拼给人和 AI 看的，本来就没有天气这一块，
 *     拿它当备份恢复出来会丢天气。
 *   - 备份要能自证身份：带 app 标记和版本号，才能对用户说清「这份文件不是星芒记录者导出的」。
 *   - 备份要把回收站里的东西也带上（deletedAt 原样保留），删掉的东西也是你的数据。
 *
 * v2 起按 sections 分块；日程与训练后来独立成块，读入时仍兼容旧文件的归属。
 * 可选 encryptedSections 按分区保存密文；解锁后的数据仍经过同一套宽容行校验。
 * v1 是扁平结构（只有日记），读到时自动当成 diary 一块，老备份仍能恢复。
 *
 * 校验刻意宽容：坏条目单独剔掉并报数，而不是整份拒绝——
 * 不该因为你备份里有一条脏数据，就让你丢掉整个备份。
 */
import type {
  DiaryDay,
  DiaryEntry,
  DiaryPreset,
  DiaryStamp,
  FinanceEntry,
  HealthFood,
  HealthIntake,
  HealthMeal,
  HealthMeasurement,
  HealthProfile,
  HealthSleep,
  HealthTraining,
  ScheduleItem,
} from '@/core/db/schema'
import { normalizeChatSessions } from '@/features/assistant/assistantChatStore'
import type { ChatSession } from '@/features/assistant/assistantChatStore'
import { readPrefs } from '@/features/settings/userPrefs'
import type { PrefSnapshot } from '@/features/settings/userPrefs'
import {
  pickDay,
  pickEntry,
  pickFinance,
  pickFood,
  pickIntake,
  pickMeal,
  pickMeasurement,
  pickPreset,
  pickProfile,
  pickSchedule,
  pickSleep,
  pickStamp,
  pickTraining,
  rows,
  bag,
} from '@/core/db/normalize'
import type { ExportFile } from './diaryExport'

const BACKUP_APP = 'starburst-recorder'

/**
 * 备份里其实有两个版本号，职责不同：
 *
 * - version：**文件摆法**的版本。1 是扁平的（entries / stamps / days 直接放顶层），
 *   2 起收进 sections 里。以后再动整体结构才升它。
 * - schemaVersion：**每行长什么样**的版本。加字段、改字段含义才升它。
 *   行级校验在 core/db/normalize.ts，旧版本的行会先在那儿补齐再进库，
 *   所以读旧备份永远不需要写一堆 if（version < 3）。
 *
 * 兼容口径（写给以后改这里的人）：
 *   - 读：不看版本号，只看字段。缺的补默认、坏的丢行、多的忽略。
 *   - 写：永远写最新形状，并把两个版本号都带上，方便以后定位。
 *   - 于是「新应用读旧备份」不需要代码，「旧应用读新备份」也不至于整份读不出来。
 */
const BACKUP_VERSION = 2
const SCHEMA_VERSION = 4

/** 备份按可独立恢复的内容分块。旧版的日程、训练仍在 readBackup 中兼容映射。 */
export type BackupSection =
  | 'diary'
  | 'schedule'
  | 'health'
  | 'training'
  | 'finance'
  | 'assistant'
  /** 外观、语言、助手记忆、技能与权限（2026-11-02 加） */
  | 'prefs'
  /** AI 模型配置、启用项与推理设置（单独分区） */
  | 'aiModels'

export const ALL_SECTIONS: BackupSection[] = [
  'diary',
  'schedule',
  'health',
  'training',
  'finance',
  'assistant',
  'prefs',
  'aiModels',
]

export interface BackupPayload {
  entries: DiaryEntry[]
  stamps: DiaryStamp[]
  days: DiaryDay[]
  /** 预设库（常用人物 / 地名），跟着日记块走 */
  presets: DiaryPreset[]
  /** 日程 / 定期任务；旧备份把它放在 diary.schedules */
  schedules: ScheduleItem[]
  profile: HealthProfile | null
  foods: HealthFood[]
  meals: HealthMeal[]
  intakes: HealthIntake[]
  sleeps: HealthSleep[]
  measurements?: HealthMeasurement[]
  trainings: HealthTraining[]
  finance: FinanceEntry[]
  /** AI 对话存档；旧备份没有这一块 */
  chats?: ChatSession[]
  /** 偏好与助手设置（localStorage 白名单快照）；旧备份没有这一块 */
  prefs?: PrefSnapshot
  /** AI 模型设置；旧版备份把这些键放在 prefs 里 */
  aiModels?: PrefSnapshot
  /** 按分区加密的用户数据。未解锁的分区只保留密文，不参与恢复。 */
  encryptedSections?: Partial<Record<BackupSection, string>>
}

export function emptyPayload(): BackupPayload {
  return {
    entries: [],
    stamps: [],
    days: [],
    presets: [],
    schedules: [],
    profile: null,
    foods: [],
    meals: [],
    intakes: [],
    sleeps: [],
    measurements: [],
    trainings: [],
    finance: [],
    chats: [],
    prefs: {},
    aiModels: {},
  }
}

/** 只保留选中块的内容；没选的块清空，导出和快照都靠它 */
export function onlySections(payload: BackupPayload, sections: BackupSection[]): BackupPayload {
  const keep = new Set(sections)
  return {
    entries: keep.has('diary') ? payload.entries : [],
    stamps: keep.has('diary') ? payload.stamps : [],
    days: keep.has('diary') ? payload.days : [],
    presets: keep.has('diary') ? payload.presets : [],
    schedules: keep.has('schedule') ? payload.schedules : [],
    profile: keep.has('health') ? payload.profile : null,
    foods: keep.has('health') ? payload.foods : [],
    meals: keep.has('health') ? payload.meals : [],
    intakes: keep.has('health') ? payload.intakes : [],
    sleeps: keep.has('health') ? payload.sleeps : [],
    measurements: keep.has('health') ? payload.measurements ?? [] : [],
    trainings: keep.has('training') ? payload.trainings : [],
    finance: keep.has('finance') ? payload.finance : [],
    chats: keep.has('assistant') ? payload.chats ?? [] : [],
    prefs: keep.has('prefs') ? readPrefs(payload.prefs, 'general') : {},
    aiModels: keep.has('aiModels')
      ? readPrefs({ ...payload.prefs, ...payload.aiModels }, 'aiModels')
      : {},
    ...(payload.encryptedSections && Object.keys(payload.encryptedSections).length > 0
      ? {
          encryptedSections: Object.fromEntries(
            Object.entries(payload.encryptedSections).filter(([section]) =>
              keep.has(section as BackupSection),
            ),
          ),
        }
      : {}),
  }
}

/** 某一块里有多少东西，导出/导入的选择框上显示 */
export function sectionSize(payload: BackupPayload, section: BackupSection): number {
  if (section === 'diary')
    return (
      payload.entries.length +
      payload.stamps.length +
      payload.days.length +
      payload.presets.length
    )
  if (section === 'health') {
    return (
      (payload.profile ? 1 : 0) +
      payload.foods.length +
      payload.meals.length +
      payload.intakes.length +
      payload.sleeps.length
      + (payload.measurements?.length ?? 0)
    )
  }
  if (section === 'schedule') return payload.schedules.length
  if (section === 'training') return payload.trainings.length
  if (section === 'assistant') return payload.chats?.length ?? 0
  if (section === 'prefs') return Object.keys(readPrefs(payload.prefs, 'general')).length
  if (section === 'aiModels') {
    return Object.keys(readPrefs({ ...payload.prefs, ...payload.aiModels }, 'aiModels')).length
  }
  return payload.finance.length
}

/** 文件里实际有内容的块 */
export function sectionsOf(payload: BackupPayload): BackupSection[] {
  return ALL_SECTIONS.filter(
    (section) =>
      sectionSize(payload, section) > 0 ||
      typeof payload.encryptedSections?.[section] === 'string',
  )
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/** 打成一份可以下载的备份文件。导入前自动存的那份用 kind 区分文件名，免得和手动导出的混在一起 */
export function buildBackup(
  payload: BackupPayload,
  kind = '备份',
  sections: BackupSection[] = ALL_SECTIONS,
): ExportFile {
  const now = new Date()
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`
  return {
    label: '备份 JSON',
    filename: `星芒记录者-${kind}-${stamp}.json`,
    mime: 'application/json',
    content: JSON.stringify(createBackupDocument(payload, sections, now), null, 2),
  }
}

/** 构造 JSON / ZIP 共用的备份对象；ZIP 会逐块序列化它，避免整份 stringify。 */
export function createBackupDocument(
  payload: BackupPayload,
  sections: BackupSection[] = ALL_SECTIONS,
  exportedAt = new Date(),
  archiveMetadata?: Record<string, unknown>,
): Record<string, unknown> {
  const data = onlySections(payload, sections)
  const keep = new Set(sections)
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: exportedAt.toISOString(),
    ...(archiveMetadata ? { cloudSync: archiveMetadata } : {}),
    sections: {
      ...(keep.has('diary')
        ? {
            diary: {
              entries: data.entries,
              stamps: data.stamps,
              days: data.days,
              presets: data.presets,
              // 老版本只认识日记块；选中两块时同时写旧位置方便回退恢复。
              schedules: data.schedules,
            },
          }
        : {}),
      ...(keep.has('health')
        ? {
            health: {
              profile: data.profile,
              foods: data.foods,
              meals: data.meals,
              intakes: data.intakes,
              sleeps: data.sleeps,
              measurements: data.measurements ?? [],
              trainings: data.trainings,
            },
          }
        : {}),
      ...(keep.has('schedule') ? { schedule: { items: data.schedules } } : {}),
      ...(keep.has('training') ? { training: { entries: data.trainings } } : {}),
      ...(keep.has('finance') ? { finance: { entries: data.finance } } : {}),
      ...(keep.has('assistant') ? { assistant: { sessions: data.chats ?? [] } } : {}),
      // 写文件前再过一遍白名单：调用方拼出来的快照也不该把脏键带出去
      ...(keep.has('prefs') ? { prefs: readPrefs(data.prefs, 'general') } : {}),
      ...(keep.has('aiModels') ? { aiModels: readPrefs(data.aiModels, 'aiModels') } : {}),
    },
  }
}

export interface BackupReadResult {
  ok: boolean
  /** 读不出来时的人话解释 */
  error: string
  payload: BackupPayload
  /** 文件里实际有内容的块，导入时要让用户勾选 */
  sections: BackupSection[]
  /** 格式不对、被剔掉的条数 */
  skipped: number
}

function fail(error: string): BackupReadResult {
  return { ok: false, error, payload: emptyPayload(), sections: [], skipped: 0 }
}

/** 读一份备份文本，校验并挑出可用的数据 */
export function readBackup(
  text: string,
  unlockedSections: Partial<Record<BackupSection, unknown>> = {},
): BackupReadResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return fail('这个文件不是 JSON，或者内容已经坏了。请选星芒记录者导出的 .json 备份文件。')
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fail('这个文件的内容不是一份备份。请选星芒记录者导出的 .json 备份文件。')
  }

  return readBackupValue(raw, unlockedSections)
}

/** 已解析的备份对象入口，ZIP 读取器用它避免再拼一份含图片 dataURL 的大 JSON 字符串。 */
export function readBackupValue(
  raw: unknown,
  unlockedSections: Partial<Record<BackupSection, unknown>> = {},
): BackupReadResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fail('这个文件的内容不是一份备份。请选星芒记录者导出的备份文件。')
  }

  const root = raw as Record<string, unknown>
  // v1 是扁平的（entries / stamps / days），v2 起都在 sections 里
  const rootSections = bag(root.sections)
  const encryptedBag = bag(root.encryptedSections)
  const legacy = Object.keys(rootSections).length === 0 && Object.keys(encryptedBag).length === 0
  const sectionsBag = { ...rootSections, ...unlockedSections }
  const encryptedSections: Partial<Record<BackupSection, string>> = {}
  for (const section of ALL_SECTIONS) {
    const value = encryptedBag[section]
    if (
      section !== 'aiModels' &&
      !Object.prototype.hasOwnProperty.call(unlockedSections, section) &&
      typeof value === 'string' &&
      value.startsWith('enc:v1:')
    ) {
      encryptedSections[section] = value
    }
  }
  const diaryBag = legacy ? root : bag(sectionsBag.diary)
  const healthBag = legacy ? {} : bag(sectionsBag.health)
  const financeBag = legacy ? {} : bag(sectionsBag.finance)
  const scheduleBag = bag(sectionsBag.schedule)
  const trainingBag = bag(sectionsBag.training)
  const assistantBag = bag(sectionsBag.assistant)
  const aiModelsBag = bag(sectionsBag.aiModels)

  const rawEntries = rows(diaryBag.entries)
  const rawStamps = rows(diaryBag.stamps)
  const rawDays = rows(diaryBag.days)
  const rawPresets = rows(diaryBag.presets)
  const rawSchedules = rows(scheduleBag.items ?? diaryBag.schedules)
  const rawFoods = rows(healthBag.foods)
  const rawMeals = rows(healthBag.meals)
  const rawIntakes = rows(healthBag.intakes)
  const rawSleeps = rows(healthBag.sleeps)
  const rawMeasurements = rows(healthBag.measurements)
  const rawTrainings = rows(trainingBag.entries ?? healthBag.trainings)
  const rawFinance = rows(financeBag.entries)
  const rawChats = rows(assistantBag.sessions ?? assistantBag.chats)
  // 偏好是平表（键 → 原值），不走 rows()；兼容旧备份里仍放在 prefs 的模型设置
  const rawPrefs = bag(sectionsBag.prefs)
  const prefs = readPrefs(rawPrefs, 'general')
  const aiModels = readPrefs({ ...rawPrefs, ...aiModelsBag }, 'aiModels')

  const entries = rawEntries.map(pickEntry).filter((item): item is DiaryEntry => item !== null)
  const stamps = rawStamps.map(pickStamp).filter((item): item is DiaryStamp => item !== null)
  const days = rawDays.map(pickDay).filter((item): item is DiaryDay => item !== null)
  const presets = rawPresets
    .map(pickPreset)
    .filter((item): item is DiaryPreset => item !== null)
  const schedules = rawSchedules
    .map(pickSchedule)
    .filter((item): item is ScheduleItem => item !== null)
  const profile = pickProfile(healthBag.profile)
  const foods = rawFoods.map(pickFood).filter((item): item is HealthFood => item !== null)
  const meals = rawMeals.map(pickMeal).filter((item): item is HealthMeal => item !== null)
  const intakes = rawIntakes.map(pickIntake).filter((item): item is HealthIntake => item !== null)
  const sleeps = rawSleeps.map(pickSleep).filter((item): item is HealthSleep => item !== null)
  const measurements = rawMeasurements
    .map(pickMeasurement)
    .filter((item): item is HealthMeasurement => item !== null)
  const trainings = rawTrainings
    .map(pickTraining)
    .filter((item): item is HealthTraining => item !== null)
  const finance = rawFinance
    .map(pickFinance)
    .filter((item): item is FinanceEntry => item !== null)
  const chats = normalizeChatSessions(rawChats)

  const payload: BackupPayload = {
    entries,
    stamps,
    days,
    presets,
    schedules,
    profile,
    foods,
    meals,
    intakes,
    sleeps,
    measurements,
    trainings,
    finance,
    chats,
    prefs,
    aiModels,
    ...(Object.keys(encryptedSections).length > 0 ? { encryptedSections } : {}),
  }

  const present = sectionsOf(payload)
  if (present.length === 0) {
    return fail('这份文件里没有任何能认出来的数据，可能不是星芒记录者导出的备份。')
  }

  const rawTotal =
    rawEntries.length +
    rawStamps.length +
    rawDays.length +
    rawPresets.length +
    rawSchedules.length +
    rawFoods.length +
    rawMeals.length +
    rawIntakes.length +
    rawSleeps.length +
    rawMeasurements.length +
    rawTrainings.length +
    rawFinance.length +
    rawChats.length +
    new Set([...Object.keys(rawPrefs), ...Object.keys(aiModelsBag)]).size +
    (healthBag.profile ? 1 : 0)
  const keptTotal =
    entries.length + stamps.length + days.length + presets.length + schedules.length + foods.length + meals.length + intakes.length + sleeps.length + measurements.length + trainings.length + finance.length + chats.length + Object.keys(prefs).length + Object.keys(aiModels).length + (profile ? 1 : 0)

  return {
    ok: true,
    error: '',
    payload,
    sections: present,
    skipped: Math.max(0, rawTotal - keptTotal),
  }
}
