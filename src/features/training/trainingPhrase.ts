/**
 * 一句话记一次训练：把「今天卧推 3 组 8/8/6，40 公斤」拆成一条训练记录。
 *
 * 提示词与解析都是纯函数，请求走 aiClient；解析结果先回填到表单里让用户改，确认后才落库。
 */
import type { HealthTraining, TrainingExerciseTag, TrainingKind } from '@/core/db/schema'
import { pickExercises } from '@/core/db/normalize'
import { newCode, newId } from '@/core/utils/id'
import { isDateKey, todayKey } from '@/core/utils/dateKey'
import { translate } from '@/shared/i18n/context'
import { chat, explainFailure, pickReply } from '@/features/ai/aiClient'
import type { AiConfig } from '@/features/ai/aiConfig'
import { recordInputContent } from '@/features/ai/aiVision'
import { MAX_REFERENCE_IMAGES } from '@/features/health/aiImages'
import type { MessageKey } from '@/shared/i18n/messages/zh'
import { inferExerciseCategories } from './exerciseLibrary'
import { exerciseTagOf } from './exerciseTags'

export interface PhraseResult {
  ok: boolean
  training?: HealthTraining
  errorKey?: MessageKey
}

const KINDS: TrainingKind[] = ['strength', 'cardio', 'mobility', 'sport', 'other']
const MUSCLES = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'fullBody', 'cardio', 'other']

export function buildPhrasePrompt(
  today: string,
  exerciseTags: TrainingExerciseTag[] = [],
): { system: string; user: string } {
  const personalActions = exerciseTags.slice(-100).map(({ id, name, kind, muscle }) => ({
    id,
    name,
    kind,
    muscle,
  }))
  return {
    system: `你在帮用户把一句话记成一次训练。只做一件事：拆出动作、组数和数字。

今天是 ${today}。

字段约定：
- kind 只能是：strength（力量）、cardio（有氧）、mobility（拉伸）、sport（球类）、other（其他）
- muscle 只能是：${MUSCLES.join(' / ')}
- 每个动作：{"name":"卧推","kind":"strength","muscle":"chest","sets":[{"reps":8,"weightKg":40,"durationSec":null,"restSec":null,"rpe":null}],"durationMin":null,"distanceKm":null,"note":""}
- 用户已有的个人动作库和历史自定义动作候选（只在动作确实相同时复用；命中时照抄 name、kind、muscle 和 id 到 tagId）：${JSON.stringify(personalActions)}
- 不属于个人动作库的动作，tagId 填 null；不要把不同动作合并，也不要自行编造 tagId
- 动作名尽量用常见标准叫法（卧推 / 上斜卧推 / 深蹲 / 硬拉 / 引体向上 / 划船 / 高位下拉 / 推举 / 弯举 / 跑步 / 骑行 等），别自造修饰词；同一动作用户历史都记标准名，方便对比进步
- 「3 组 8/8/6」要拆成三组，reps 分别是 8、8、6
- 「3 组 12 次 40kg」拆成三组，每组 reps 12、weightKg 40
- 不确定的数字填 null，不要编造负重
- 只有用户明确说出训练时刻时才填写 time；否则 time 填空字符串
- 有氧可以只给 durationMin 和 distanceKm，sets 留空数组
- kcalBurned 只在用户明确说出消耗大卡时才填，否则 null，不要自己估算
- 只输出一个 JSON 对象，不要代码块、不要解释、不要开场白

格式：
{"dateKey":"${today}","time":"","kind":"strength","title":"","exercises":[{"name":"卧推","tagId":null,"kind":"strength","muscle":"chest","sets":[],"durationMin":null,"distanceKm":null,"note":""}],"durationMin":null,"kcalBurned":null,"feeling":null,"note":""}`,
    user: '',
  }
}

function stripFence(text: string) {
  return text
    .trim()
    .replace(/^```[a-z]*\s*\n?/i, '')
    .replace(/\n?```$/, '')
    .trim()
}

function nullablePositive(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max
    ? value
    : null
}

export function parseTrainingPhrase(
  reply: string,
  today = todayKey(),
  exerciseTags: TrainingExerciseTag[] = [],
): PhraseResult {
  const json = stripFence(reply).match(/\{[\s\S]*\}/)?.[0]
  if (!json) return { ok: false, errorKey: 'training.phraseEmpty' }

  let data: Record<string, unknown>
  try {
    data = JSON.parse(json) as Record<string, unknown>
  } catch {
    return { ok: false, errorKey: 'training.phraseEmpty' }
  }

  const exercises = pickExercises(data.exercises).map((exercise) => {
    const suggested = exercise.tagId
      ? exerciseTags.find((tag) => tag.id === exercise.tagId)
      : undefined
    const matched = suggested?.name.trim() === exercise.name ? suggested : exerciseTagOf(exercise.name, exerciseTags)
    if (matched) {
      return {
        ...exercise,
        kind: matched.kind,
        muscle: matched.muscle,
        tagId: matched.id,
      }
    }
    const withoutTag = { ...exercise }
    delete withoutTag.tagId
    return inferExerciseCategories([withoutTag])[0]
  })
  if (exercises.length === 0) return { ok: false, errorKey: 'training.phraseEmpty' }

  const kind = KINDS.includes(data.kind as TrainingKind) ? (data.kind as TrainingKind) : 'other'
  const rawDate = typeof data.dateKey === 'string' ? data.dateKey : ''
  const rawTime = typeof data.time === 'string' ? data.time : ''
  const feeling = nullablePositive(data.feeling, 5)

  return {
    ok: true,
    training: {
      id: newId(),
      code: newCode(),
      dateKey: isDateKey(rawDate) ? rawDate : today,
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : '',
      kind,
      title: typeof data.title === 'string' ? data.title.trim() : '',
      exercises,
      durationMin: nullablePositive(data.durationMin, 1440),
      kcalBurned: nullablePositive(data.kcalBurned, 10000),
      feeling: feeling === null ? null : Math.round(feeling),
      note: typeof data.note === 'string' ? data.note.trim() : '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      deletedAt: null,
    },
  }
}

export interface PhraseAnalysis {
  ok: boolean
  training: HealthTraining | null
  error: string
}

export async function analyzeTrainingPhrase(
  config: AiConfig,
  phrase: string,
  today = todayKey(),
  exerciseTags: TrainingExerciseTag[] = [],
  images: string[] = [],
): Promise<PhraseAnalysis> {
  const prompt = buildPhrasePrompt(today, exerciseTags)
  const content = recordInputContent(config, phrase, images.slice(0, MAX_REFERENCE_IMAGES),
    '请读取训练记录或截图中清楚可辨的动作与数据。多张图片重复显示同一组时只记一次。没有明确动作或活动类型时，exercises 留空；看不清的数字填 null。')
  const result = await chat({
    baseUrl: config.baseUrl.trim(),
    apiKey: config.apiKey.trim(),
    model: config.model.trim(),
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content },
    ],
    temperature: 0.2,
  })

  if (!result.ok) {
    return { ok: false, training: null, error: explainFailure(result, config.baseUrl) }
  }

  const parsed = parseTrainingPhrase(pickReply(result.body), today, exerciseTags)
  if (!parsed.ok || !parsed.training) {
    return {
      ok: false,
      training: null,
      error: translate(parsed.errorKey ?? 'training.phraseEmpty'),
    }
  }
  return { ok: true, training: parsed.training, error: '' }
}
