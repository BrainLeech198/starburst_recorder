/**
 * 训练模块的全部计算。组件只渲染，不自己算数字。
 *
 * 口径写死在这里，页面、助手、导出都调同一套，避免「列表说 3 组、详情说 4 组」。
 * 只统计 `deletedAt === null` 的记录：调用方一般已经过滤，这里仍再防一次。
 */
import type { HealthTraining, TrainingSet } from '@/core/db/schema'
import { shiftDay } from '@/core/utils/dateKey'
import type { MessageKey } from '@/shared/i18n/messages/zh'
import { KIND_MET, resolveExercise } from './exerciseLibrary'

export interface DaySummary {
  sessions: number
  totalSets: number
  totalReps: number
  volumeSets: number
  volumeKg: number
  totalDurationMin: number
  /** 当天消耗合计；全部都没记就返回 null，不显示 */
  totalKcal: number | null
  muscles: string[]
}

export interface WeekSummary {
  sessions: number
  days: number
  volumeKg: number
  volumeSets: number
  previousVolumeKg: number
  previousVolumeSets: number
  muscleCount: Record<string, number>
  gapDays: number
}

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string

function alive(trainings: HealthTraining[]) {
  return trainings.filter((training) => training.deletedAt === null)
}

function setsOf(trainings: HealthTraining[]): TrainingSet[] {
  return trainings.flatMap((training) =>
    (training.exercises ?? []).flatMap((exercise) => exercise.sets ?? []),
  )
}

export function setLoadText(set: TrainingSet, t: Translate): string {
  if (set.loadMode === 'bodyweight') return t('training.loadBodyweight')
  if (set.loadMode === 'assisted') {
    return set.weightKg === null ? t('training.assistanceLabel') : `${t('training.assistanceLabel')} ${set.weightKg}`
  }
  return set.weightKg === null ? '' : `${set.weightKg} ${t('training.weightKg')}`
}

/** 辅助重量不算外部负重。未标记的旧组沿用原重量口径。 */
export function externalLoadKgOf(set: TrainingSet): number | null {
  return set.loadMode === 'assisted' || set.loadMode === 'bodyweight' ? null : set.weightKg
}

export function externalVolumeOfSets(sets: TrainingSet[]): { volumeKg: number; volumeSets: number } {
  let total = 0
  let volumeSets = 0
  for (const set of sets) {
    const load = externalLoadKgOf(set)
    if (set.reps === null || load === null) continue
    total += set.reps * load
    volumeSets++
  }
  return { volumeKg: Math.round(total * 10) / 10, volumeSets }
}

export function volumeOf(trainings: HealthTraining[]): number {
  return externalVolumeOfSets(setsOf(trainings)).volumeKg
}

export function volumeSetCount(trainings: HealthTraining[]): number {
  return externalVolumeOfSets(setsOf(alive(trainings))).volumeSets
}

/** 单次训练的时长：整场 → 各动作时长之和 → 各组秒数换算 */
export function durationOf(training: HealthTraining): number {
  if (training.durationMin !== null && training.durationMin !== undefined) {
    return training.durationMin
  }
  const exerciseMinutes = (training.exercises ?? [])
    .map((exercise) => exercise.durationMin)
    .filter((minutes): minutes is number => minutes !== null && minutes !== undefined)
  if (exerciseMinutes.length > 0) {
    return exerciseMinutes.reduce((sum, minutes) => sum + minutes, 0)
  }
  const seconds = setsOf([training])
    .map((set) => set.durationSec)
    .filter((value): value is number => value !== null && value !== undefined)
    .reduce((sum, value) => sum + value, 0)
  return Math.round(seconds / 60)
}

export function summarizeDay(trainings: HealthTraining[]): DaySummary {
  const rows = alive(trainings)
  const sets = setsOf(rows)
  const muscles = new Set<string>()
  let kcalSum = 0
  let kcalCount = 0
  for (const training of rows) {
    for (const exercise of training.exercises ?? []) {
      if (exercise.muscle) muscles.add(exercise.muscle)
    }
    if (training.kcalBurned !== null && training.kcalBurned !== undefined) {
      kcalSum += training.kcalBurned
      kcalCount += 1
    }
  }
  return {
    sessions: rows.length,
    totalSets: sets.length,
    totalReps: sets.reduce((sum, set) => sum + (set.reps ?? 0), 0),
    volumeSets: volumeSetCount(rows),
    volumeKg: volumeOf(rows),
    totalDurationMin: rows.reduce((sum, training) => sum + durationOf(training), 0),
    totalKcal: kcalCount > 0 ? kcalSum : null,
    muscles: [...muscles],
  }
}

/** 周一为一周起点：1=周一 … 7=周日 */
export function weekdayOf(dateKey: string): number {
  const day = new Date(`${dateKey}T00:00:00Z`).getUTCDay()
  return ((day + 6) % 7) + 1
}

export function weekStartOf(dateKey: string): string {
  return shiftDay(dateKey, -(weekdayOf(dateKey) - 1))
}

export function weekRange(dateKey: string): { from: string; to: string } {
  const from = weekStartOf(dateKey)
  return { from, to: shiftDay(from, 6) }
}

/** 两个 dateKey 之间差几天：按 UTC 解析，跨时区不会差一天 */
export function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  return Math.round((end - start) / 86_400_000)
}

/**
 * `trainings` 至少覆盖本周与上一周，否则「比上周」算不准。
 * `gapDays` 用全部记录算，不受本周范围影响；从未训练返回 -1。
 */
export function summarizeWeek(
  trainings: HealthTraining[],
  weekStart: string,
  today: string,
): WeekSummary {
  const rows = alive(trainings)
  const end = shiftDay(weekStart, 6)
  const previousStart = shiftDay(weekStart, -7)
  const previousEnd = shiftDay(weekStart, -1)
  const thisWeek = rows.filter(
    (training) => training.dateKey >= weekStart && training.dateKey <= end,
  )
  const lastWeek = rows.filter(
    (training) => training.dateKey >= previousStart && training.dateKey <= previousEnd,
  )

  const muscleCount: Record<string, number> = {}
  for (const training of thisWeek) {
    for (const exercise of training.exercises ?? []) {
      if (!exercise.muscle) continue
      muscleCount[exercise.muscle] = (muscleCount[exercise.muscle] ?? 0) + 1
    }
  }

  const latest = rows.reduce<string | null>(
    (best, training) => (best === null || training.dateKey > best ? training.dateKey : best),
    null,
  )

  return {
    sessions: thisWeek.length,
    days: new Set(thisWeek.map((training) => training.dateKey)).size,
    volumeKg: volumeOf(thisWeek),
    volumeSets: volumeSetCount(thisWeek),
    previousVolumeKg: volumeOf(lastWeek),
    previousVolumeSets: volumeSetCount(lastWeek),
    muscleCount,
    gapDays: latest === null ? -1 : daysBetween(latest, today),
  }
}

/** 标题兜底：没填标题就用第一个动作的标准名；都没有返回空串，界面再退回类型名 */
export function trainingLabel(training: HealthTraining): string {
  const title = training.title.trim()
  if (title !== '') return title
  const first = (training.exercises ?? []).find((exercise) => exercise.name.trim() !== '')
  return first ? first.name : ''
}

/** 容量：整数部分加千位分隔，最多留一位小数 */
export function formatVolume(kg: number): string {
  const rounded = Math.round(kg * 10) / 10
  const [whole, fraction] = String(rounded).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction ? `${grouped}.${fraction} kg` : `${grouped} kg`
}

/** 时长：超过一小时显示「1 小时 20 分」，否则「45 分钟」 */
export function formatDuration(minutes: number, t: Translate): string {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return t('training.minutesShort', { n: total })
  return t('training.hoursMinutes', { h: Math.floor(total / 60), m: total % 60 })
}

/**
 * 估算一次训练消耗的大卡：kcal = MET × 体重(kg) × 时长(h)。
 *
 * 只做占位提示，用户点「采用」才落库，所以宁可保守也别乱报：
 * - 没体重或没时长返回 null（无从估起）。
 * - MET 按动作加权：动作填了时长就按时长加权，否则各动作等权。
 * - 动作的 MET 从动作库取，取不到按训练类型的默认 MET 兜底。
 */
export function estimateTrainingKcal(
  training: HealthTraining,
  bodyWeightKg: number | null,
): number | null {
  if (bodyWeightKg === null || bodyWeightKg <= 0) return null
  const minutes = durationOf(training)
  if (minutes <= 0) return null

  const exercises = training.exercises ?? []
  let met: number
  if (exercises.length === 0) {
    met = KIND_MET[training.kind]
  } else {
    const mets = exercises.map(
      (exercise) => resolveExercise(exercise.name).met ?? KIND_MET[exercise.kind ?? training.kind],
    )
    const durations = exercises.map((exercise) => exercise.durationMin ?? 0)
    const durationSum = durations.reduce((sum, value) => sum + value, 0)
    if (durationSum > 0 && durations.every((value) => value > 0)) {
      // 每个动作都填了时长：按时长加权
      met = mets.reduce((sum, value, at) => sum + value * durations[at], 0) / durationSum
    } else {
      // 有动作没填时长：等权平均，不瞎猜权重
      met = mets.reduce((sum, value) => sum + value, 0) / mets.length
    }
  }

  return Math.round(met * bodyWeightKg * (minutes / 60))
}
