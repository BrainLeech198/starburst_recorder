/**
 * 一句话 / 睡眠卡片截图 → 结构化睡眠。
 *
 * 跟 foodVision、mealPhrase 一样分两段：这里只说「怎么问」和「怎么解析」，
 * 请求走 aiClient；解析写成纯函数，方便用假回答做单测。
 *
 * 只读用户说过的、或截图上清楚写着的数字：没读到就留空，不推测、不补造。
 * 识别结果只用于预填表单，用户核对后点保存才落库。
 */
import type { ChatContentPart } from '@/platform/desktop'
import { toDateKey } from '@/core/utils/dateKey'
import { chat, explainFailure, pickReply } from '@/features/ai/aiClient'
import type { AiConfig } from '@/features/ai/aiConfig'
import type { SleepStage, SleepStageEvent, SleepWakeEvent } from '@/core/db/schema'
import { translate } from '@/shared/i18n/context'
import { referenceImageParts } from './aiImages'

/** 一夜最多记这么多次夜醒，跟睡眠弹窗的上限一致 */
const MAX_WAKE_EVENTS = 20
/** 防止复杂曲线把识别结果和备份撑得过大 */
const MAX_STAGE_EVENTS = 120
/** 单项分期最多 24 小时，超出说明模型读错了 */
const MAX_STAGE_MINUTES = 1440

/** 从一句话或截图里读出来的一夜；读不到的字段保持空值 */
export interface SleepGuess {
  /** 截图或原话里的日期，'YYYY-MM-DD'；没认出来是空串 */
  dateKey: string
  /** 就寝时刻，'HH:MM'；没读到是空串 */
  bedtime: string
  /** 起床时刻，'HH:MM'；没读到是空串 */
  wakeTime: string
  /** 深睡分钟数；null 表示没读到 */
  deepMinutes: number | null
  /** 浅睡分钟数；null 表示没读到 */
  lightMinutes: number | null
  /** 快速眼动（REM）分钟数；null 表示没读到 */
  remMinutes: number | null
  /** 主观质量 1–5；null 表示没读到或没评价 */
  quality: number | null
  /** 夜醒次数；null 表示没读到 */
  wakeCount: number | null
  /** 夜间总清醒分钟；没读到且无逐条事件时为 null */
  wakeMinutes: number | null
  /** 逐条夜醒；只有原话或截图给了具体时刻才填 */
  wakeEvents: SleepWakeEvent[]
  /** 分期图有清晰时间轴时识别出的区间；从图估算的边界会标记 estimated */
  stageEvents: SleepStageEvent[]
}

const SYSTEM_PROMPT = `你在帮用户把睡眠数据填进记录表。用户可能说一句话，也可能给一张或多张睡眠 App 的截图（例如华为运动健康），有时两者都有。

只读用户明确说过的、或截图上清楚写着的数字，不要推测、不要补造。

规矩：
- 时刻一律 24 小时制 HH:MM；没读到就填空字符串
- 时长一律换算成整分钟：「7 小时 57 分」= 477，「1h59m」= 119
- deep / light / rem 分别是深睡、浅睡、快速眼动（REM）的分钟数；截图只写了「深睡」就只填 deep，其余留 null
- 清醒次数填 wakeCount；清醒总分钟填 wakeMinutes。截图如果列出清醒次数和总时长，即使没有每次醒来的时刻也要读出来
- 如果分期曲线的颜色和时间刻度都能辨认，按横轴位置估算每段的起止时刻，填 stageEvents：stage 只用 awake / deep / light / rem，格式 {"start":"HH:MM","end":"HH:MM","stage":"deep","estimated":true}；从曲线估边界一律标记 estimated:true
- 只有清楚可读的时间文字才作为精确 wakeEvents；如果清醒段来自曲线位置，则把相应 awake 区间也填入 stageEvents，并标记 estimated:true。看不清横轴时不要造时间段，只填能读出的清醒次数 / 总分钟
- 入睡时刻 bedtime、起床时刻 wakeTime 只在真正出现时填
- 日期 date 写成 YYYY-MM-DD；看不出来就填空字符串
- 质量 quality 只在用户明确评价时填 1–5，否则 null
- 多张图片可能是同一晚的不同页面：合并互补字段，重复指标不要相加；日期或数值冲突时，只填能确认属于同一晚且清楚可读的值，其余留空，不要把不同夜晚拼成一条
- 所有读不到的数值字段填 null，不要填 0
- 只输出一个 JSON 对象，不要代码块、不要解释、不要开场白

格式：
{"date":"2026-12-02","bedtime":"23:10","wakeTime":"07:07","deepMinutes":119,"lightMinutes":300,"remMinutes":58,"wakeCount":1,"wakeMinutes":5,"wakeEvents":[{"time":"03:20","minutes":5}],"stageEvents":[{"start":"23:10","end":"01:09","stage":"deep","estimated":true}],"quality":null}`

/** 模型偶尔还是会把 JSON 包进代码块，先剥掉 */
function stripFence(text: string): string {
  return text
    .trim()
    .replace(/^```[a-z]*\s*\n?/i, '')
    .replace(/\n?```$/, '')
    .trim()
}

/** 各种写法收成 'HH:MM'：23:10 / 23:10:00 / 23点10分 / 7点；认不出返回空串 */
function clockText(value: unknown): string {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  const matched =
    raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/) ?? raw.match(/^(\d{1,2})\s*[点时]\s*(\d{1,2})?\s*分?$/)
  if (!matched) return ''
  const hour = Number(matched[1])
  const minute = matched[2] === undefined ? 0 : Number(matched[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return ''
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/** 日期收成 'YYYY-MM-DD'；不存在的日期（2 月 30 日）直接丢掉 */
function dateKeyText(value: unknown): string {
  if (typeof value !== 'string') return ''
  const matched = value
    .trim()
    .match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/)
  if (!matched) return ''
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return ''
  }
  return toDateKey(date)
}

/** 时长换算成整分钟：支持 119、"119分钟"、"1小时59分"、"1h59m" */
function minutesText(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : null
  }
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text === '') return null
  const compound = text.match(
    /(\d+(?:\.\d+)?)\s*(?:小时|时|h|H)\s*(?:(\d+(?:\.\d+)?)\s*(?:分钟|分|m|M))?/,
  )
  if (compound) {
    const hours = Number(compound[1])
    const minutes = compound[2] === undefined ? 0 : Number(compound[2])
    return Math.round(hours * 60 + minutes)
  }
  const plain = text.match(/-?\d+(?:\.\d+)?/)
  return plain ? Math.round(Number(plain[0])) : null
}

/** 分期分钟：只认 0–1440，越界说明读错了，按没读到处理 */
function stageMinutes(value: unknown): number | null {
  const minutes = minutesText(value)
  return minutes !== null && minutes >= 0 && minutes <= MAX_STAGE_MINUTES ? minutes : null
}

/**
 * 把模型回复解析成睡眠预填数据。一条有效信息都没有就返回 null，
 * 交给调用方提示重说；坏字段单独丢弃，不牵连整份结果。
 */
export function parseSleepReply(reply: string): SleepGuess | null {
  const json = stripFence(reply).match(/\{[\s\S]*\}/)?.[0]
  if (!json) return null

  let data: Record<string, unknown>
  try {
    data = JSON.parse(json) as Record<string, unknown>
  } catch {
    return null
  }

  const bedtime = clockText(data.bedtime)
  const wakeTime = clockText(data.wakeTime)
  const deepMinutes = stageMinutes(data.deepMinutes ?? data.deep)
  const lightMinutes = stageMinutes(data.lightMinutes ?? data.light)
  const remMinutes = stageMinutes(data.remMinutes ?? data.rem)
  const rawQuality = minutesText(data.quality)
  const quality =
    rawQuality !== null && rawQuality >= 1 && rawQuality <= 5 ? Math.round(rawQuality) : null
  const rawWakeCount = minutesText(data.wakeCount ?? data.awakenings)
  const wakeCount =
    rawWakeCount !== null && rawWakeCount >= 0 && rawWakeCount <= 99
      ? Math.round(rawWakeCount)
      : null
  const rawWakeMinutes = stageMinutes(data.wakeMinutes ?? data.awakeMinutes)

  const rawEvents = Array.isArray(data.wakeEvents)
    ? data.wakeEvents
    : Array.isArray(data.wakes)
      ? data.wakes
      : []
  const wakeEvents: SleepWakeEvent[] = []
  for (const raw of rawEvents) {
    if (!raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const time = clockText(record.time)
    const minutes = minutesText(record.minutes)
    if (time === '' || minutes === null || minutes < 0 || minutes > MAX_STAGE_MINUTES) continue
    wakeEvents.push({ time, minutes, ...(record.estimated === true ? { estimated: true } : {}) })
    if (wakeEvents.length >= MAX_WAKE_EVENTS) break
  }

  const rawStageEvents = Array.isArray(data.stageEvents)
    ? data.stageEvents
    : Array.isArray(data.stages)
      ? data.stages
      : []
  const stageEvents: SleepStageEvent[] = []
  const validStages = new Set<SleepStage>(['awake', 'deep', 'light', 'rem'])
  for (const raw of rawStageEvents) {
    if (!raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const start = clockText(record.start)
    const end = clockText(record.end)
    const stage = record.stage as SleepStage
    if (start === '' || end === '' || start === end || !validStages.has(stage)) continue
    stageEvents.push({
      start,
      end,
      stage,
      ...(record.estimated === false ? {} : { estimated: true }),
    })
    if (stageEvents.length >= MAX_STAGE_EVENTS) break
  }

  // 可读曲线可能只给分期区间，没有单独的逐条夜醒字段；从 awake 段补出事件用于扣时长。
  if (wakeEvents.length === 0) {
    for (const event of stageEvents) {
      if (event.stage !== 'awake') continue
      const start = Number(event.start.slice(0, 2)) * 60 + Number(event.start.slice(3))
      const end = Number(event.end.slice(0, 2)) * 60 + Number(event.end.slice(3))
      const minutes = end > start ? end - start : end + 24 * 60 - start
      if (minutes > 0 && minutes <= 1440) {
        wakeEvents.push({ time: event.start, minutes, estimated: event.estimated ?? true })
      }
      if (wakeEvents.length >= MAX_WAKE_EVENTS) break
    }
  }

  const empty =
    bedtime === '' &&
    wakeTime === '' &&
    deepMinutes === null &&
    lightMinutes === null &&
    remMinutes === null &&
    quality === null &&
    wakeCount === null &&
    rawWakeMinutes === null &&
    wakeEvents.length === 0 &&
    stageEvents.length === 0
  if (empty) return null

  return {
    dateKey: dateKeyText(data.date ?? data.dateKey),
    bedtime,
    wakeTime,
    deepMinutes,
    lightMinutes,
    remMinutes,
    quality,
    wakeCount: wakeCount ?? (wakeEvents.length > 0 ? wakeEvents.length : null),
    wakeMinutes: rawWakeMinutes,
    wakeEvents,
    stageEvents,
  }
}

export interface SleepInput {
  /** 用户的一句话；只给截图时可以为空 */
  phrase?: string
  /** 压缩后的截图 dataURL；最多三张，只随本次请求发送，不落库、不进备份 */
  images?: string[]
}

export interface SleepAnalyzeResult {
  ok: boolean
  /** 识别成功时的预填数据 */
  guess: SleepGuess | null
  /** 失败时的人话解释 */
  error: string
  ms: number
}

/** 把一句话和/或多张截图组装成一次模型输入。 */
export function buildSleepUserContent(phrase: string, images: string[] = []): string | ChatContentPart[] {
  const imageParts = referenceImageParts(images)
  if (imageParts.length === 0) return phrase
  return [
    {
      type: 'text',
      text: phrase || '请合并这些睡眠 App 截图中同一晚的睡眠数据。',
    },
    ...imageParts,
  ]
}

/** 把一句话和/或多张截图交给模型，拿回可预填的睡眠数据 */
export async function analyzeSleep(
  config: AiConfig,
  input: SleepInput,
): Promise<SleepAnalyzeResult> {
  const phrase = (input.phrase ?? '').trim()
  const content = buildSleepUserContent(phrase, input.images)

  const result = await chat({
    baseUrl: config.baseUrl.trim(),
    apiKey: config.apiKey.trim(),
    model: config.model.trim(),
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content },
    ],
    temperature: 0,
  })

  if (!result.ok) {
    return { ok: false, guess: null, error: explainFailure(result, config.baseUrl), ms: result.ms }
  }

  const guess = parseSleepReply(pickReply(result.body))
  if (!guess) {
    return {
      ok: false,
      guess: null,
      error: translate('health.err.sleepNotRecognized'),
      ms: result.ms,
    }
  }
  return { ok: true, guess, error: '', ms: result.ms }
}
