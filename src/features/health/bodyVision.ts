/**
 * 一句话 / 体脂秤截图 → 结构化体重与围度。
 *
 * 跟 sleepVision、foodVision 一样分两段：这里只负责「怎么问」和「怎么解析」，
 * 请求走 aiClient；解析写成纯函数，方便用假回答做单测。
 *
 * 只读用户说过的、或截图上清楚写着的数字：没读到就留空，不推测、不补造。
 * 识别结果只用于预填表单，用户核对后点保存才落库。
 */
import type { ChatContentPart } from '@/platform/desktop'
import { toDateKey } from '@/core/utils/dateKey'
import { chat, explainFailure, pickReply } from '@/features/ai/aiClient'
import type { AiConfig } from '@/features/ai/aiConfig'
import { translate } from '@/shared/i18n/context'

/** 围度字段名，跟 MeasurementsPage 的 FIELDS 对齐 */
export type BodyMeasurementKey =
  | 'waistCm'
  | 'abdomenCm'
  | 'chestCm'
  | 'upperArmCm'
  | 'thighCm'
  | 'calfCm'
  | 'neckCm'

/** 从一句话或截图里读出来的身体数据；读不到的字段保持空值 */
export interface BodyGuess {
  /** 截图或原话里的日期，'YYYY-MM-DD'；没认出来是空串 */
  dateKey: string
  /** 体重公斤；null 表示没读到 */
  weightKg: number | null
  /** 体脂率百分比；null 表示没读到 */
  bodyFatPct: number | null
  /** 各部位围度厘米数；只收读到的部位 */
  measurements: Partial<Record<BodyMeasurementKey, number>>
}

const SYSTEM_PROMPT = `你在帮用户把体重和身体围度填进记录表。用户可能说一句话，也可能给一张体脂秤或健康 App 的截图，有时两者都有。

只读用户明确说过的、或截图上清楚写着的数字，不要推测、不要补造。

规矩：
- weightKg 是体重公斤数；「72.4kg」「144斤」都要换算成公斤（1 斤 = 0.5 公斤）
- bodyFatPct 是体脂率百分比数字，如 18.6
- 围度一律换算成厘米：waistCm 腰围、abdomenCm 腹围、chestCm 胸围、upperArmCm 臂围、thighCm 大腿围、calfCm 小腿围、neckCm 颈围
- 「82cm」「82 厘米」「0.82 米」都按厘米换算
- 日期 date 写成 YYYY-MM-DD；「今天」「昨晚」按当前日期理解；看不出来就填空字符串
- 所有读不到的数值字段填 null，不要填 0，不要根据身高体重「估算」体脂或围度
- 只输出一个 JSON 对象，不要代码块、不要解释、不要开场白

格式：
{"date":"2026-12-02","weightKg":72.4,"bodyFatPct":18.6,"waistCm":82,"abdomenCm":null,"chestCm":null,"upperArmCm":null,"thighCm":null,"calfCm":null,"neckCm":null}`

/** 模型偶尔还是会把 JSON 包进代码块，先剥掉 */
function stripFence(text: string): string {
  return text
    .trim()
    .replace(/^```[a-z]*\s*\n?/i, '')
    .replace(/\n?```$/, '')
    .trim()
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

/** 取第一个有限数字（模型可能带单位写字符串）；坏值返回 null */
function numberValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const matched = value.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
  if (!matched) return null
  const parsed = Number(matched[0])
  return Number.isFinite(parsed) ? parsed : null
}

/** 数值收进合法区间，越界按没读到处理 */
function inRange(value: unknown, min: number, max: number): number | null {
  const parsed = numberValue(value)
  return parsed !== null && parsed >= min && parsed <= max ? parsed : null
}

const MEASUREMENT_KEYS: BodyMeasurementKey[] = [
  'waistCm',
  'abdomenCm',
  'chestCm',
  'upperArmCm',
  'thighCm',
  'calfCm',
  'neckCm',
]

/**
 * 把模型回复解析成身体数据预填。一条有效信息都没有就返回 null，
 * 交给调用方提示重说；坏字段单独丢弃，不牵连整份结果。
 */
export function parseBodyReply(reply: string): BodyGuess | null {
  const json = stripFence(reply).match(/\{[\s\S]*\}/)?.[0]
  if (!json) return null

  let data: Record<string, unknown>
  try {
    data = JSON.parse(json) as Record<string, unknown>
  } catch {
    return null
  }

  const weightKg = inRange(data.weightKg ?? data.weight, 20, 400)
  const bodyFatPct = inRange(data.bodyFatPct ?? data.bodyFat, 1, 75)
  const measurements: Partial<Record<BodyMeasurementKey, number>> = {}
  for (const key of MEASUREMENT_KEYS) {
    const value = inRange(data[key], 20, 250)
    if (value !== null) measurements[key] = value
  }

  if (weightKg === null && bodyFatPct === null && Object.keys(measurements).length === 0) {
    return null
  }
  return { dateKey: dateKeyText(data.date ?? data.dateKey), weightKg, bodyFatPct, measurements }
}

export interface BodyInput {
  /** 用户的一句话；只给截图时可以为空 */
  phrase?: string
  /** 压缩后的截图 dataURL；不落库、不进备份 */
  image?: string
}

export interface BodyAnalyzeResult {
  ok: boolean
  /** 识别成功时的预填数据 */
  guess: BodyGuess | null
  /** 失败时的人话解释 */
  error: string
  ms: number
}

/** 把一句话和/或一张截图交给模型，拿回可预填的身体数据 */
export async function analyzeBody(config: AiConfig, input: BodyInput): Promise<BodyAnalyzeResult> {
  const phrase = (input.phrase ?? '').trim()
  const content: string | ChatContentPart[] = input.image
    ? [
        {
          type: 'text',
          text: phrase || '这是我的体重/体脂数据截图，请读出身体数据。',
        },
        { type: 'image_url', image_url: { url: input.image } },
      ]
    : phrase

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

  const guess = parseBodyReply(pickReply(result.body))
  if (!guess) {
    return {
      ok: false,
      guess: null,
      error: translate('health.err.bodyNotRecognized'),
      ms: result.ms,
    }
  }
  return { ok: true, guess, error: '', ms: result.ms }
}
