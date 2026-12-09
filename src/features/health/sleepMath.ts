/**
 * 睡眠的纯计算：在床跨度、真实睡眠时长、分期时间轴、夜醒汇总与排序。
 *
 * 只认 'HH:MM'（进库前 normalize 已经兜过底）。时长是派生值不落库：
 * sleepMinutes 算在床跨度，nightSleepMinutes 再参考完整分期或已知夜醒分钟。
 */
import type { HealthSleep, SleepNap, SleepStage, SleepWakeEvent } from '@/core/db/schema'

function minutesOf(clock: string): number {
  const [hour, minute] = clock.split(':').map(Number)
  return hour * 60 + minute
}

/** 这一夜睡了多少分钟：起床时刻不比就寝早就说明跨了零点，自动 +24h */
export function sleepMinutes(bedtime: string, wakeTime: string): number {
  const bed = minutesOf(bedtime)
  const wake = minutesOf(wakeTime)
  return wake >= bed ? wake - bed : wake + 24 * 60 - bed
}

/** 三项分期齐全时以分期合计作为真正睡眠时长；不齐全时从在床时长扣除夜醒。 */
export function nightSleepMinutes(
  sleep: Pick<
    HealthSleep,
    | 'bedtime'
    | 'wakeTime'
    | 'deepMinutes'
    | 'lightMinutes'
    | 'remMinutes'
    | 'wakeEvents'
    | 'wakeCount'
    | 'wakeMinutes'
  >,
): number {
  const stages = [sleep.deepMinutes, sleep.lightMinutes, sleep.remMinutes]
  if (stages.every((value) => typeof value === 'number')) {
    return stages.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  }

  const inBed = sleepMinutes(sleep.bedtime, sleep.wakeTime)
  const awake = sleepWakeStats(sleep).minutes ?? 0
  return Math.max(0, inBed - Math.min(inBed, Math.max(0, awake)))
}

export interface SleepTimelineSegment {
  stage: SleepStage
  /** 从就寝开始计算的分钟偏移，已裁剪到在床时段内 */
  startMin: number
  durationMin: number
}

/**
 * 把设备 / AI 分期和夜醒转成可绘制的在床时间轴。
 * 已有清醒分期时不再叠加 wakeEvents，避免同一段清醒重复显示。
 */
export function sleepTimelineSegments(
  sleep: Pick<HealthSleep, 'bedtime' | 'wakeTime' | 'wakeEvents' | 'stageEvents'>,
): SleepTimelineSegment[] {
  const inBed = sleepMinutes(sleep.bedtime, sleep.wakeTime)
  if (inBed <= 0) return []

  const stageEvents = Array.isArray(sleep.stageEvents) ? sleep.stageEvents : []
  const hasAwakeStages = stageEvents.some((event) => event.stage === 'awake')
  const segments: SleepTimelineSegment[] = []

  for (const event of stageEvents) {
    const startMin = nightOffset(event.start, sleep.bedtime)
    const durationMin = clockSpanMinutes(event.start, event.end)
    appendClippedSegment(segments, event.stage, startMin, durationMin, inBed)
  }

  if (!hasAwakeStages) {
    for (const event of sleep.wakeEvents ?? []) {
      appendClippedSegment(
        segments,
        'awake',
        nightOffset(event.time, sleep.bedtime),
        event.minutes,
        inBed,
      )
    }
  }

  return segments.sort((a, b) => a.startMin - b.startMin)
}

function clockSpanMinutes(start: string, end: string): number {
  const diff = minutesOf(end) - minutesOf(start)
  return diff > 0 ? diff : diff + 24 * 60
}

function appendClippedSegment(
  segments: SleepTimelineSegment[],
  stage: SleepStage,
  startMin: number,
  durationMin: number,
  inBed: number,
): void {
  if (!Number.isFinite(startMin) || !Number.isFinite(durationMin) || durationMin <= 0) return
  const clippedStart = Math.max(0, startMin)
  const clippedEnd = Math.min(inBed, startMin + durationMin)
  if (clippedEnd <= clippedStart) return
  segments.push({ stage, startMin: clippedStart, durationMin: clippedEnd - clippedStart })
}

/** 时长拆成小时与分钟，给「X 小时 Y 分」这类文案用 */
export function sleepParts(minutes: number): { h: number; m: number } {
  const safe = Math.max(0, Math.round(minutes))
  return { h: Math.floor(safe / 60), m: safe % 60 }
}

/** 根据夜醒开始时间与持续分钟推导结束时刻，跨零点会自动回到次日。 */
export function sleepWakeEndTime(time: string, minutes: number): string {
  const end = (minutesOf(time) + Math.max(0, Math.round(minutes))) % (24 * 60)
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
}

/** 从就寝时刻算起的偏移分钟：跨零点后的事件排在后面 */
function nightOffset(clock: string, bedtime: string): number {
  const diff = minutesOf(clock) - minutesOf(bedtime)
  return diff < 0 ? diff + 24 * 60 : diff
}

/** 按这一夜的先后顺序排列夜醒，跨零点也不会把凌晨的醒错排到最前 */
export function sortWakeEvents<T extends { time: string }>(events: T[], bedtime: string): T[] {
  return [...events].sort((a, b) => nightOffset(a.time, bedtime) - nightOffset(b.time, bedtime))
}

/**
 * 夜醒的次数与累计分钟：有逐条事件时以事件为准，否则退回旧记录里的汇总字段。
 * 展示、评价、导出都走这一处，避免新旧两种口径各算一套。
 */
export function sleepWakeStats(sleep: {
  wakeEvents?: SleepWakeEvent[] | null
  wakeCount?: number | null
  wakeMinutes?: number | null
}): { count: number | null; minutes: number | null } {
  const events = Array.isArray(sleep.wakeEvents) ? sleep.wakeEvents : []
  if (events.length > 0) {
    return {
      count: events.length,
      minutes: events.reduce((sum, event) => sum + event.minutes, 0),
    }
  }
  return {
    count: typeof sleep.wakeCount === 'number' ? sleep.wakeCount : null,
    minutes: typeof sleep.wakeMinutes === 'number' ? sleep.wakeMinutes : null,
  }
}

/** 小憩按开始时刻排序，展示时不会因为录入顺序乱掉 */
export function sortNaps<T extends { start: string }>(naps: T[]): T[] {
  return [...naps].sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
}

/** 小憩是白天的同一次睡眠：结束必须晚于开始，跨零点或倒置都按 0 分算 */
export function napMinutes(nap: SleepNap): number {
  const diff = minutesOf(nap.end) - minutesOf(nap.start)
  return diff > 0 ? diff : 0
}

/** 小憩次数与总分钟；小憩时长不混进夜间睡眠 */
export function sleepNapStats(naps?: SleepNap[] | null): { count: number; minutes: number } {
  const list = Array.isArray(naps) ? naps : []
  return {
    count: list.length,
    minutes: list.reduce((sum, nap) => sum + napMinutes(nap), 0),
  }
}
