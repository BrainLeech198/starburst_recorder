/**
 * 内置动作库：纯静态数据，不建表、不落库。
 *
 * 用户第一次点选记时先看「常用」八个，再搜。搜不到也能直接保存；
 * 自定义动作不写进这份静态库，确认保存训练后会进入健康档案的个人动作库。
 */
import type { TrainingKind } from '@/core/db/schema'

export interface LibraryExercise {
  name: string
  kind: TrainingKind
  muscle: string
  /** 英文与常见叫法，供搜索与 AI 匹配 */
  aliases: string[]
  /** 标准代谢当量，用来估算消耗大卡；缺省按大类兜底 */
  met?: number
  /**
   * 包含匹配关键词：用户写的名字里带上这些词就归到本动作。
   * 只给「词本身足够独特」的动作配，宁缺勿滥——
   * 比如「深蹲」不配，否则「深蹲跳」会被误吞成「深蹲」。
   */
  match?: string[]
}

/** 没在库里找到时，按大类兜底的 MET */
export const KIND_MET: Record<TrainingKind, number> = {
  strength: 5.0,
  cardio: 6.0,
  mobility: 3.0,
  sport: 6.5,
  other: 5.0,
}

export const EXERCISE_LIBRARY: LibraryExercise[] = [
  { name: '卧推', kind: 'strength', muscle: 'chest', aliases: ['bench press', 'bench', '平板卧推'], met: 5.0, match: ['卧推'] },
  { name: '上斜卧推', kind: 'strength', muscle: 'chest', aliases: ['incline bench', 'incline press'], met: 5.0, match: ['上斜卧推'] },
  { name: '俯卧撑', kind: 'strength', muscle: 'chest', aliases: ['push up', 'pushup'], met: 5.0 },
  { name: '哑铃飞鸟', kind: 'strength', muscle: 'chest', aliases: ['dumbbell fly', 'fly'], met: 5.0 },
  { name: '深蹲', kind: 'strength', muscle: 'legs', aliases: ['squat', '杠铃深蹲'], met: 5.0 },
  { name: '硬拉', kind: 'strength', muscle: 'back', aliases: ['deadlift'], met: 5.0, match: ['硬拉'] },
  { name: '引体向上', kind: 'strength', muscle: 'back', aliases: ['pull up', 'pullup', '引体'], met: 6.0, match: ['引体'] },
  { name: '杠铃划船', kind: 'strength', muscle: 'back', aliases: ['barbell row', 'row'], met: 5.0, match: ['划船'] },
  { name: '坐姿划船', kind: 'strength', muscle: 'back', aliases: ['seated row', 'cable row'], met: 5.0 },
  { name: '高位下拉', kind: 'strength', muscle: 'back', aliases: ['lat pulldown', 'pulldown', '下拉'], met: 5.0, match: ['下拉'] },
  { name: '推举', kind: 'strength', muscle: 'shoulders', aliases: ['overhead press', 'ohp', '肩推'], met: 5.0, match: ['推举'] },
  { name: '侧平举', kind: 'strength', muscle: 'shoulders', aliases: ['lateral raise'], met: 4.0 },
  { name: '面拉', kind: 'strength', muscle: 'shoulders', aliases: ['face pull'], met: 4.0 },
  { name: '哑铃弯举', kind: 'strength', muscle: 'arms', aliases: ['bicep curl', 'curl', '弯举'], met: 4.0 },
  { name: '三头下压', kind: 'strength', muscle: 'arms', aliases: ['triceps pushdown', 'pushdown', '绳索下压'], met: 4.0 },
  { name: '双杠臂屈伸', kind: 'strength', muscle: 'arms', aliases: ['dip', '臂屈伸'], met: 5.0 },
  { name: '腿举', kind: 'strength', muscle: 'legs', aliases: ['leg press'], met: 5.0, match: ['腿举'] },
  { name: '弓步蹲', kind: 'strength', muscle: 'legs', aliases: ['lunge', '箭步蹲'], met: 5.0, match: ['弓步', '箭步'] },
  { name: '腿弯举', kind: 'strength', muscle: 'legs', aliases: ['leg curl'], met: 4.0 },
  { name: '腿屈伸', kind: 'strength', muscle: 'legs', aliases: ['leg extension'], met: 4.0 },
  { name: '提踵', kind: 'strength', muscle: 'legs', aliases: ['calf raise'], met: 4.0 },
  { name: '臀桥', kind: 'strength', muscle: 'legs', aliases: ['glute bridge', 'hip thrust', '臀推'], met: 4.0 },
  { name: '平板支撑', kind: 'strength', muscle: 'core', aliases: ['plank'], met: 4.0 },
  { name: '卷腹', kind: 'strength', muscle: 'core', aliases: ['crunch', '仰卧起坐', 'sit up'], met: 4.0, match: ['卷腹'] },
  { name: '悬垂举腿', kind: 'strength', muscle: 'core', aliases: ['hanging leg raise', '举腿'], met: 5.0 },
  { name: '俄罗斯转体', kind: 'strength', muscle: 'core', aliases: ['russian twist'], met: 4.0 },
  { name: '跑步', kind: 'cardio', muscle: 'cardio', aliases: ['run', 'running', '慢跑', 'jog'], met: 9.8, match: ['跑步'] },
  { name: '快走', kind: 'cardio', muscle: 'cardio', aliases: ['walk', 'walking', '走路', '健走'], met: 3.5 },
  { name: '骑行', kind: 'cardio', muscle: 'cardio', aliases: ['cycling', 'bike', '单车', '动感单车'], met: 7.5, match: ['骑行'] },
  { name: '游泳', kind: 'cardio', muscle: 'cardio', aliases: ['swim', 'swimming', '自由泳', '蛙泳'], met: 8.0, match: ['游泳'] },
  { name: '跳绳', kind: 'cardio', muscle: 'cardio', aliases: ['jump rope', 'skip'], met: 11.0, match: ['跳绳'] },
  { name: '椭圆机', kind: 'cardio', muscle: 'cardio', aliases: ['elliptical', '椭圆'], met: 5.0 },
  { name: '划船机', kind: 'cardio', muscle: 'cardio', aliases: ['rowing machine', 'erg'], met: 7.0, match: ['划船机'] },
  { name: '爬楼机', kind: 'cardio', muscle: 'cardio', aliases: ['stair climber', 'stairs'], met: 9.0 },
  { name: '开合跳', kind: 'cardio', muscle: 'fullBody', aliases: ['jumping jack'], met: 8.0 },
  { name: '波比跳', kind: 'cardio', muscle: 'fullBody', aliases: ['burpee'], met: 8.0 },
  { name: '拉伸', kind: 'mobility', muscle: 'fullBody', aliases: ['stretch', 'stretching'], met: 3.0, match: ['拉伸'] },
  { name: '瑜伽', kind: 'mobility', muscle: 'fullBody', aliases: ['yoga'], met: 3.0 },
  { name: '泡沫轴放松', kind: 'mobility', muscle: 'other', aliases: ['foam roll', '泡沫轴'], met: 2.5 },
  { name: '篮球', kind: 'sport', muscle: 'fullBody', aliases: ['basketball'], met: 6.5, match: ['篮球'] },
  { name: '羽毛球', kind: 'sport', muscle: 'fullBody', aliases: ['badminton'], met: 5.5, match: ['羽毛球'] },
  { name: '足球', kind: 'sport', muscle: 'legs', aliases: ['football', 'soccer'], met: 7.0, match: ['足球'] },
  { name: '网球', kind: 'sport', muscle: 'fullBody', aliases: ['tennis'], met: 7.0, match: ['网球'] },
  { name: '徒步', kind: 'sport', muscle: 'legs', aliases: ['hiking', 'hike', '爬山'], met: 6.0, match: ['徒步'] },
]

/** 第一次点选记时直接摆出来的八个 */
const COMMON_NAMES = ['卧推', '深蹲', '硬拉', '引体向上', '杠铃划船', '推举', '跑步', '平板支撑']

export const COMMON_EXERCISES: LibraryExercise[] = COMMON_NAMES.map((name) =>
  EXERCISE_LIBRARY.find((item) => item.name === name),
).filter((item): item is LibraryExercise => item !== undefined)

function matches(item: LibraryExercise, query: string) {
  if (item.name.toLowerCase().includes(query)) return true
  return item.aliases.some((alias) => alias.toLowerCase().includes(query))
}

/** 中文名与英文别名都能命中；结果按库里的顺序，不重复 */
export function searchExercises(query: string, limit = 20): LibraryExercise[] {
  const keyword = query.trim().toLowerCase()
  if (keyword === '') return EXERCISE_LIBRARY.slice(0, limit)
  const seen = new Set<string>()
  const found: LibraryExercise[] = []
  for (const item of EXERCISE_LIBRARY) {
    if (seen.has(item.name) || !matches(item, keyword)) continue
    seen.add(item.name)
    found.push(item)
    if (found.length >= limit) break
  }
  return found
}

/** 按名字或别名找一条，用来补全类型与部位 */
export function findExercise(name: string): LibraryExercise | undefined {
  const keyword = name.trim().toLowerCase()
  if (keyword === '') return undefined
  return EXERCISE_LIBRARY.find(
    (item) =>
      item.name.toLowerCase() === keyword ||
      item.aliases.some((alias) => alias.toLowerCase() === keyword),
  )
}

export interface ResolvedExercise {
  /** 统计分组用的稳定键：命中库就是标准名，否则 custom:清洗名 */
  key: string
  /** 展示名：命中库就是标准名，否则保留用户原文（去首尾空白） */
  name: string
  kind: TrainingKind
  muscle: string
  met?: number
  /** 是否命中内置库；false 时 kind / muscle 不可信，调用方保留自己的 */
  matched: boolean
}

/**
 * 清洗动作名：全角转半角、压掉多余空白、去掉尾部括号补充，最后统一小写。
 * 「卧推（杠铃）」「下拉练背  」都能落到同一个可比对的形态。
 */
export function cleanExerciseName(raw: string): string {
  const half = raw
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  return half.replace(/[（(][^（()）]*[）)]$/, '').trim()
}

/**
 * 把用户或模型写的动作名归一到标准动作。
 *
 * 顺序：精确命中标准名 / 别名 → 按 match 关键词包含匹配（取最长命中，
 * 避免「上斜卧推」被「卧推」吞掉）→ 都不中就保留原文当自定义动作。
 * 键不落库，统计与展示都现算；以后补一个别名，历史数据自动归并。
 */
export function resolveExercise(raw: string): ResolvedExercise {
  const cleaned = cleanExerciseName(raw)
  const original = raw.trim()
  if (cleaned === '') {
    return { key: 'custom:', name: original, kind: 'other', muscle: 'other', matched: false }
  }
  const fromLibrary = (item: LibraryExercise): ResolvedExercise => ({
    key: item.name,
    name: item.name,
    kind: item.kind,
    muscle: item.muscle,
    met: item.met,
    matched: true,
  })
  const exact = EXERCISE_LIBRARY.find(
    (item) =>
      item.name.toLowerCase() === cleaned ||
      item.aliases.some((alias) => alias.toLowerCase() === cleaned),
  )
  if (exact) return fromLibrary(exact)
  let best: LibraryExercise | null = null
  let bestLength = 0
  for (const item of EXERCISE_LIBRARY) {
    for (const token of item.match ?? []) {
      const keyword = token.toLowerCase()
      if (keyword.length <= bestLength || !cleaned.includes(keyword)) continue
      best = item
      bestLength = keyword.length
    }
  }
  if (best) return fromLibrary(best)
  return { key: `custom:${cleaned}`, name: original, kind: 'other', muscle: 'other', matched: false }
}

/** 统计分组键：不同写法命中同一动作时归到同一个键 */
export function exerciseKeyOf(name: string): string {
  return resolveExercise(name).key
}

/** 展示名：命中库给标准名，库外保留原文 */
export function canonicalNameOf(name: string): string {
  return resolveExercise(name).name
}

/**
 * 落库前的动作名归一：命中内置库就写标准名，并顺手校正 kind / muscle；
 * 库外动作原样保留。给一句话记与助手写操作共用，保证新数据从源头统一。
 */
export function canonicalizeExercises<
  T extends { name: string; kind: TrainingKind; muscle: string },
>(exercises: T[]): T[] {
  return exercises.map((exercise) => {
    const known = resolveExercise(exercise.name)
    if (!known.matched) return exercise
    return { ...exercise, name: known.name, kind: known.kind, muscle: known.muscle }
  })
}
