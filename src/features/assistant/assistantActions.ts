/**
 * 待确认动作的真正执行层。
 *
 * 模型只负责提出一条动作，真正写库永远发生在用户点「确认」之后：
 *   assistantActionBuild.ts → 参数校验与描述（纯函数）
 *   executeAssistantAction → 写库，并留下撤销所需的最小信息
 *   undoAssistantAction → 按同样的信息撤回
 *
 * 撤销信息可以序列化（recordId / previous），所以刷新页面后
 * 之前确认过的条目仍然能撤销。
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
  HealthProfile,
  HealthSleep,
  HealthTraining,
  ScheduleItem,
} from '@/core/db/schema'
import { newCode, newId } from '@/core/utils/id'
import {
  addStamp,
  createEntry,
  removeDiaryPreset,
  removeEntry,
  removeStamp,
  restoreDiaryPreset,
  restoreEntry,
  restoreStamp,
  saveDiaryPreset,
  entryByCode,
  stampById,
  setWeather,
  updateContent,
  updateStamp,
} from '@/features/diary/diaryRepo'
import { addFinance, financeById, removeFinance, restoreFinance, saveFinance } from '@/features/finance/financeRepo'
import { removeSchedule, restoreSchedule, saveSchedule } from '@/features/schedule/scheduleRepo'
import { checkInFor, checkInPatch, donePatch, isDoneOn, occursOn } from '@/features/schedule/scheduleMath'
import {
  addIntake,
  assistantData,
  exportAllData,
  healthFoodById,
  healthMealById,
  healthProfile,
  deleteHealthProfile,
  removeHealthFood,
  removeHealthMeal,
  removeHealthSleep,
  removeIntake,
  restoreHealthFood,
  restoreHealthMeal,
  restoreHealthSleep,
  restoreIntake,
  saveHealthFood,
  saveHealthMeal,
  saveHealthProfile,
  saveHealthSleep,
  saveIntake,
  sleepOfDay,
} from '@/features/health/healthRepo'
import {
  addMemory,
  resolveMemoryTarget,
  restoreMemory,
  loadMemories,
  removeMemory,
  updateMemory,
  type AssistantMemory,
  type AssistantMemoryKind,
} from './assistantMemory'
import {
  removeHealthTraining,
  restoreHealthTraining,
  saveHealthTraining,
} from '@/features/training/trainingRepo'
import { hasCheckInRoom, mealSnapshot, type AssistantAction } from './assistantActionBuild'
import { undoWeighWrite } from './assistantWeighUndo'
import { toDiaryImages } from './assistantAttachments'
import { emptyProfile } from '@/features/health/healthMath'
import { isDateKey } from '@/core/utils/dateKey'
import { pickTags } from '@/core/db/normalize'
import { translate } from '@/shared/i18n/context'
import { restoreCandidate, restoreRows, type RestoreKind } from './assistantRestoreTarget'

function sameTraining(current: HealthTraining, snapshot: HealthTraining) {
  return JSON.stringify(current) === JSON.stringify(snapshot)
}

function rethrowTrainingConflict(error: unknown): never {
  if (error instanceof Error && error.message.includes('STALE_TRAINING')) {
    throw new Error(translate('training.editConflict'))
  }
  throw error
}

const trashRepos = {
  diary: [restoreEntry, removeEntry], stamp: [restoreStamp, removeStamp],
  preset: [restoreDiaryPreset, removeDiaryPreset], schedule: [restoreSchedule, removeSchedule],
  food: [restoreHealthFood, removeHealthFood], meal: [restoreHealthMeal, removeHealthMeal],
  intake: [restoreIntake, removeIntake], sleep: [restoreHealthSleep, removeHealthSleep],
  training: [restoreHealthTraining, removeHealthTraining], finance: [restoreFinance, removeFinance],
} satisfies Record<RestoreKind, [(id: string) => Promise<void>, (id: string) => Promise<void>]>

// Store a digest rather than duplicating record contents and attachments in chat history.
async function restoreFingerprint(row: ReturnType<typeof restoreRows>[number]) {
  const input = new TextEncoder().encode(JSON.stringify({ ...row, deletedAt: null }))
  const digest = await crypto.subtle.digest('SHA-256', input)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function checkMeal(data: Awaited<ReturnType<typeof assistantData>>, snapshot: Pick<HealthIntake, 'name' | 'grams' | 'kcal' | 'protein' | 'carbs' | 'fat'> & { mealId: string; requestedGrams?: number; components?: HealthIntake['components'] }) {
  const current = mealSnapshot({ data }, { mealId: snapshot.mealId, grams: snapshot.requestedGrams ?? snapshot.grams })
  const fields = ['name', 'grams', 'kcal', 'protein', 'carbs', 'fat'] as const
  if (!current || fields.some((key) => current[key] !== snapshot[key]) ||
    JSON.stringify(current.components) !== JSON.stringify(snapshot.components)) {
    throw new Error(translate('assistant.mealUnavailable'))
  }
}

function currentMemory(action: Extract<AssistantAction, { kind: 'memoryEdit' | 'memoryDelete' }>) {
  const target = action.id ? resolveMemoryTarget(loadMemories(), action.id, action.text) : null
  if (!target || target.text !== action.text || target.updatedAt !== action.expectedUpdatedAt) {
    throw new Error(translate('assistant.memoryTargetUnavailable'))
  }
  return target
}

function checkMoveSource(
  action: { newDate?: string; id?: string; dateKey: string; expectedUpdatedAt?: number },
  row: { id: string; dateKey: string; updatedAt: number } | undefined,
) {
  if (action.newDate === undefined) return
  if (!isDateKey(action.newDate)) throw new Error(translate('assistant.dateMove.invalid'))
  if (!row || !action.id || row.id !== action.id || row.dateKey !== action.dateKey || row.updatedAt !== action.expectedUpdatedAt) {
    throw new Error(translate('assistant.dateMove.stale'))
  }
}

type PhotoAction = Extract<AssistantAction, { kind: 'recordPhotoAttach' }>

function attachmentUnavailable() {
  return new Error(translate('assistant.attachmentUnavailable'))
}

function photoTargetMatches(action: PhotoAction, row: { id: string; code?: string; deletedAt: number | null } | undefined) {
  return row?.id === action.id && (row.code ?? row.id) === action.code && row.deletedAt === null
}

async function attachRecordPhotos(action: PhotoAction, urls: string[]): Promise<ActionDone> {
  const { id, expectedUpdatedAt } = action
  const check = (row: { id: string; code?: string; deletedAt: number | null; updatedAt: number } | undefined) => {
    if (!photoTargetMatches(action, row) || row?.updatedAt !== expectedUpdatedAt) throw attachmentUnavailable()
  }
  if (action.target === 'diary' || action.target === 'stamp') {
    const photos = await toDiaryImages(urls)
    const row = action.target === 'diary' ? await entryByCode(action.code) : await stampById(id)
    check(row)
    if (!row) throw attachmentUnavailable()
    const ids = photos.map((photo) => photo.id)
    const images = [...row.images, ...photos]
    if (images.length > 9) throw attachmentUnavailable()
    if (action.target === 'diary') {
      const suffix = `${row.content ? '\n\n' : ''}${ids.map((photoId) => `[[img:${photoId}]]`).join('\n')}`
      await updateContent(id, row.content + suffix, images)
    } else {
      await updateStamp(id, { images })
    }
    return { recordId: id, previous: { ids } }
  }
  const digest = await photoDigest(urls)
  if (action.target === 'finance') {
    const row = await financeById(id)
    check(row)
    if (!row || row.photos.length + urls.length > 9 || urls.some((url) => row.photos.includes(url)) || new Set(urls).size !== urls.length) throw attachmentUnavailable()
    await saveFinance({ ...row, photos: [...row.photos, ...urls] })
    return { recordId: id, previous: { count: urls.length, digest } }
  }
  if (urls.length !== 1) throw attachmentUnavailable()
  const [photo] = urls
  if (action.target === 'food') {
    const row = await healthFoodById(id)
    check(row)
    if (!row || row.photo !== null) throw attachmentUnavailable()
    await saveHealthFood({ ...row, photo: photo! })
  } else if (action.target === 'meal') {
    const row = await healthMealById(id)
    check(row)
    if (!row || row.photo !== null) throw attachmentUnavailable()
    await saveHealthMeal({ ...row, photo: photo! })
  } else {
    throw attachmentUnavailable()
  }
  return { recordId: id, previous: { count: 1, digest } }
}

async function photoDigest(urls: string[]) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(urls)))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function undoRecordPhotos(action: PhotoAction, done: ActionDone) {
  const { id } = action
  const snapshot = done.previous as { ids?: string[]; count?: number; digest?: string } | undefined
  if (done.recordId !== id || !snapshot) throw attachmentUnavailable()
  if (action.target === 'diary' || action.target === 'stamp') {
    const row = action.target === 'diary' ? await entryByCode(action.code) : await stampById(id)
    const ids = snapshot.ids
    if (!row || !photoTargetMatches(action, row) || !ids?.length || !ids.every((photoId) => row.images.some((photo) => photo.id === photoId))) throw attachmentUnavailable()
    const images = row.images.filter((photo) => !ids.includes(photo.id))
    if (action.target === 'diary') {
      const marks = ids.map((photoId) => `[[img:${photoId}]]`).join('\n')
      if (row.content !== marks && !row.content.endsWith(`\n\n${marks}`)) throw attachmentUnavailable()
      const content = row.content === marks ? '' : row.content.slice(0, -(marks.length + 2))
      await updateContent(id, content, images)
    } else await updateStamp(id, { images })
    return
  }
  const count = snapshot.count
  if (!count || count < 1 || count > 3 || !Number.isInteger(count) || !snapshot.digest) throw attachmentUnavailable()
  if (action.target === 'finance') {
    const row = await financeById(id)
    if (!row || !photoTargetMatches(action, row) || await photoDigest(row.photos.slice(-count)) !== snapshot.digest) throw attachmentUnavailable()
    await saveFinance({ ...row, photos: row.photos.slice(0, -count) })
  } else if (action.target === 'food') {
    const row = await healthFoodById(id)
    if (!row?.photo || !photoTargetMatches(action, row) || await photoDigest([row.photo]) !== snapshot.digest) throw attachmentUnavailable()
    await saveHealthFood({ ...row, photo: null })
  } else if (action.target === 'meal') {
    const row = await healthMealById(id)
    if (!row?.photo || !photoTargetMatches(action, row) || await photoDigest([row.photo]) !== snapshot.digest) throw attachmentUnavailable()
    await saveHealthMeal({ ...row, photo: null })
  } else throw attachmentUnavailable()
}

export type { AssistantAction, ActionBuildContext } from './assistantActionBuild'
export {
  buildAssistantAction,
  describeAction,
} from './assistantActionBuild'

/** 撤销需要的最小信息；要能 JSON 序列化，刷新后还能用 */
export interface ActionDone {
  recordId: string | null
  previous?: unknown
}

/**
 * 真正写库。动作来自用户确认过的卡片，所以这里不再问第二次。
 * 失败直接抛错，由界面显示原因，不静默吞掉。
 */
export async function executeAssistantAction(
  action: AssistantAction,
  resolveImages?: (source: import('./assistantActionBuild').SubmittedImages) => string[],
): Promise<ActionDone> {
  if (action.kind === 'restoreRecord') {
    const matches = (data: Awaited<ReturnType<typeof assistantData>> | Awaited<ReturnType<typeof exportAllData>>) => {
      const target = restoreCandidate(data, action.recordKind, action.code)
      return target && target.row.id === action.id && target.row.createdAt === action.createdAt &&
        target.row.updatedAt === action.updatedAt && target.deletedAt === action.deletedAt ? target.row : null
    }
    const target = matches(await exportAllData())
    if (!target) throw new Error(translate('assistant.restoreUnavailable'))
    const fingerprint = await restoreFingerprint(target)
    if (!matches(await assistantData())) throw new Error(translate('assistant.restoreUnavailable'))
    await trashRepos[action.recordKind][0](action.id)
    const restored = restoreRows(await assistantData(), action.recordKind).find((row) => row.id === action.id)
    if (!restored || restored.deletedAt !== null || restored.createdAt !== action.createdAt) {
      throw new Error(translate('assistant.restoreUnavailable'))
    }
    return { recordId: action.id, previous: fingerprint }
  }

  const now = Date.now()
  const data = await assistantData()

  if (action.kind === 'scheduleCreate') {
    const item: ScheduleItem = {
      id: newId(), code: newCode(), dateKey: action.dateKey, time: action.time,
      endDate: action.repeat === 'none' ? null : action.endDate,
      title: action.title, note: action.note, repeat: action.repeat,
      weeklyDays: action.weeklyDays, monthlyDays: action.monthlyDays, yearlyDates: action.yearlyDates, remind: action.remind,
      doneAt: null, doneDays: [], checkIns: [], createdAt: now, updatedAt: now, deletedAt: null,
    }
    await saveSchedule(item)
    return { recordId: item.id }
  }

  if (action.kind === 'recordPhotoAttach') {
    const urls = resolveImages?.(action.attachment)
    if (!urls || urls.length === 0 || urls.length !== action.attachment.images.length) throw attachmentUnavailable()
    return attachRecordPhotos(action, urls)
  }

  if (action.kind === 'scheduleCheckIn') {
    const urls = action.attachment ? resolveImages?.(action.attachment) : []
    if (!urls || (action.attachment && urls.length !== action.attachment.images.length)) {
      throw new Error(translate('assistant.attachmentUnavailable'))
    }
    const item = data.schedules.find((row) => row.id === action.id && row.code === action.code && row.deletedAt === null)
    const date = action.dateKey
    if (!item || item.updatedAt !== action.expectedUpdatedAt || !isDateKey(date) || !occursOn(item, date) || !hasCheckInRoom(item, date)) {
      throw new Error(translate('assistant.checkInUnavailable'))
    }
    const before = checkInFor(item, date)
    const photos = [...(before?.photos ?? []), ...await toDiaryImages(urls)]
    if (photos.length > 9) throw new Error(translate('schedule.checkIn.photoLimit'))
    const applied = {
      ...item,
      ...donePatch(item, date, true, action.recordedAt ?? now),
      ...checkInPatch(item, date, { note: action.note ?? before?.note ?? '', photos }, action.recordedAt, true),
      updatedAt: now,
    }
    await saveSchedule(applied, item.updatedAt)
    return { recordId: item.id, previous: { checkIn: before, applied: checkInFor(applied, date), done: isDoneOn(item, date), doneAt: item.doneAt } }
  }

  if (action.kind === 'scheduleEdit') {
    const item = data.schedules.find((row) => row.deletedAt === null && row.code === action.code)
    if (!item) throw new Error('这条日程已经不在了，刷新后再看一次。')
    const repeat = action.repeat ?? item.repeat
    const weeklyDays = repeat === 'weekly' ? (action.weeklyDays ?? item.weeklyDays) : []
    const monthlyDays = repeat === 'monthly' ? (action.monthlyDays ?? item.monthlyDays ?? []) : []
    const yearlyDates = repeat === 'yearly' ? (action.yearlyDates ?? item.yearlyDates ?? []) : []
    if (repeat === 'weekly' && weeklyDays.length === 0) throw new Error('每周重复时至少选一个星期。')
    if (repeat === 'monthly' && monthlyDays.length === 0) throw new Error('每月重复时至少选一个日期。')
    if (repeat === 'yearly' && yearlyDates.length === 0) throw new Error('每年重复时至少选一个日期。')
    await saveSchedule({
      ...item,
      dateKey: action.newDateKey ?? item.dateKey,
      endDate: repeat === 'none' ? null : action.endDate ?? item.endDate ?? null,
      time: action.time ?? item.time,
      title: action.newTitle ?? item.title,
      note: action.note ?? item.note,
      repeat,
      weeklyDays,
      monthlyDays,
      yearlyDates,
      remind: action.remind ?? item.remind,
      updatedAt: now,
    })
    return { recordId: item.id, previous: item }
  }

  if (action.kind === 'scheduleDelete') {
    const item = data.schedules.find((row) => row.deletedAt === null && row.code === action.code)
    if (!item) throw new Error('这条日程已经不在了，刷新后再看一次。')
    await removeSchedule(item.id)
    return { recordId: item.id, previous: item }
  }

  if (action.kind === 'diaryEdit') {
    const brief = data.entries.find((item) => item.deletedAt === null && (action.id ? item.id === action.id : item.code === action.code))
    const entry = brief ? await entryByCode(brief.code) : undefined
    checkMoveSource(action, entry?.deletedAt === null ? entry : undefined)
    if (!entry || entry.deletedAt !== null) throw new Error('这篇日记已经不在了，刷新后再看一次。')
    await updateContent(entry.id, action.content, entry.images, action.newDate)
    return { recordId: entry.id, previous: entry }
  }

  if (action.kind === 'stampEdit') {
    const stamp = data.stamps.find((item) => item.deletedAt === null && (action.id ? item.id === action.id : item.code === action.code))
    checkMoveSource(action, stamp)
    if (!stamp) throw new Error('这条随记已经不在了，刷新后再看一次。')
    await updateStamp(stamp.id, {
      ...(action.newDate === undefined ? {} : { dateKey: action.newDate }),
      ...(action.time === undefined ? {} : { time: action.time }),
      ...(action.content === undefined ? {} : { content: action.content }),
    })
    return { recordId: stamp.id, previous: stamp }
  }

  if (action.kind === 'financeEdit') {
    const brief = data.finance.find((item) => item.deletedAt === null && (action.id ? item.id === action.id : item.code === action.code))
    const entry = brief ? await financeById(brief.id) : undefined
    checkMoveSource(action, entry?.deletedAt === null ? entry : undefined)
    if (!entry || entry.deletedAt !== null) throw new Error('这笔收支已经不在了，刷新后再看一次。')
    const patch: Partial<FinanceEntry> = {
      ...(action.newDate === undefined ? {} : { dateKey: action.newDate }),
      ...(action.name === undefined ? {} : { name: action.name }),
      ...(action.amount === undefined ? {} : { amount: action.amount }),
      ...(action.direction === undefined ? {} : { kind: action.direction }),
      ...(action.category === undefined ? {} : { category: action.category }),
      ...(action.note === undefined ? {} : { note: action.note }),
    }
    await saveFinance({ ...entry, ...patch, updatedAt: now })
    return { recordId: entry.id, previous: entry }
  }

  if (action.kind === 'financeDelete' || action.kind === 'stampDelete' || action.kind === 'intakeDelete') {
    const record =
      action.kind === 'financeDelete'
        ? data.finance.find((item) => item.deletedAt === null && item.code === action.code)
        : action.kind === 'stampDelete'
          ? data.stamps.find((item) => item.deletedAt === null && item.code === action.code)
          : data.intakes.find((item) => item.deletedAt === null && item.code === action.code)
    if (!record) throw new Error('这条记录已经不在了，刷新后再看一次。')
    if (action.kind === 'financeDelete') await removeFinance(record.id)
    else if (action.kind === 'stampDelete') await removeStamp(record.id)
    else await removeIntake(record.id)
    return { recordId: record.id, previous: record }
  }

  if (action.kind === 'sleepDelete') {
    const sleep = data.sleeps.find((item) => item.deletedAt === null && item.dateKey === action.dateKey)
    if (!sleep) throw new Error('这天的睡眠记录已经不在了。')
    await removeHealthSleep(sleep.id)
    return { recordId: sleep.id, previous: sleep }
  }

  if (action.kind === 'diaryDelete') {
    const entry = data.entries.find((item) => item.deletedAt === null && item.code === action.code)
    if (!entry) throw new Error('这篇日记已经不在了，刷新后再看一次。')
    await removeEntry(entry.id)
    return { recordId: entry.id, previous: entry }
  }

  if (action.kind === 'intakeEdit') {
    const intake = data.intakes.find((item) => item.deletedAt === null && (action.id ? item.id === action.id : item.code === action.code))
    checkMoveSource(action, intake)
    if (!intake) throw new Error('这笔摄入已经不在了，刷新后再看一次。')
    let patch: Partial<HealthIntake> = {
      ...(action.newDate === undefined ? {} : { dateKey: action.newDate }),
      ...(action.time === undefined ? {} : { time: action.time }),
      ...(action.name === undefined ? {} : { name: action.name }),
      ...(action.grams === undefined ? {} : { grams: action.grams }),
      ...(action.kcal === undefined ? {} : { kcal: action.kcal }),
      ...(action.protein === undefined ? {} : { protein: action.protein }),
      ...(action.carbs === undefined ? {} : { carbs: action.carbs }),
      ...(action.fat === undefined ? {} : { fat: action.fat }),
    }
    if (action.meal) {
      if (action.foodId !== undefined) throw new Error(translate('assistant.mealMixedReplacement'))
      checkMeal(data, action.meal)
      const { mealId, name, grams, kcal, protein, carbs, fat, components } = action.meal
      patch = { ...patch, mealId, name, grams, kcal, protein, carbs, fat, components, foodId: null, source: 'library' }
    }
    // 换了食物、或者只改了克数又没给热量：按食物库重算，别留着旧营养
    const foodId = action.foodId ?? intake.foodId
    const reweigh = action.foodId !== undefined || (action.grams !== undefined && action.kcal === undefined)
    if (!action.meal && foodId && reweigh) {
      const food = data.foods.find((item) => item.id === foodId && item.deletedAt === null)
      if (food) {
        const grams = action.grams ?? intake.grams
        const ratio = grams / 100
        patch = {
          ...patch,
          foodId: food.id,
          name: food.name,
          grams,
          kcal: Math.round(food.kcal * ratio),
          protein: Math.round(food.protein * ratio * 10) / 10,
          carbs: Math.round(food.carbs * ratio * 10) / 10,
          fat: Math.round(food.fat * ratio * 10) / 10,
          source: 'library',
          ...(action.foodId === undefined ? {} : { mealId: null, components: null }),
        }
      } else if (action.foodId !== undefined) {
        throw new Error('食物库里没有这条食物了，刷新后再试。')
      }
    }
    const saved = await saveIntake({ ...intake, ...patch, updatedAt: now }, intake.updatedAt)
    return { recordId: intake.id, previous: { intake, appliedAt: saved.updatedAt } }
  }

  if (action.kind === 'sleepEdit') {
    const sleep = data.sleeps.find((item) => item.deletedAt === null && item.dateKey === action.dateKey)
    if (!sleep) throw new Error('这天的睡眠记录已经不在了。')
    checkMoveSource(action, sleep)
    if (action.id && (action.id !== sleep.id || action.expectedUpdatedAt !== sleep.updatedAt)) {
      throw new Error(translate('assistant.dateMove.stale'))
    }
    const next: HealthSleep = {
      ...sleep,
      dateKey: action.newDate ?? sleep.dateKey,
      ...(action.nap ? { naps: [...sleep.naps, action.nap] } : {}),
      ...(action.bedtime === undefined ? {} : { bedtime: action.bedtime }),
      ...(action.wakeTime === undefined ? {} : { wakeTime: action.wakeTime }),
      ...(action.quality === undefined ? {} : { quality: action.quality }),
      ...(action.note === undefined ? {} : { note: action.note }),
      updatedAt: now,
    }
    const saved = await saveHealthSleep(next, { dateKey: sleep.dateKey, updatedAt: sleep.updatedAt })
    return { recordId: sleep.id, previous: { sleep, appliedAt: saved.updatedAt } }
  }

  if (action.kind === 'weighDelete') {
    const profile = await healthProfile()
    if (!profile) throw new Error('还没有身体档案。')
    const weighIns = profile.weighIns.filter((item) => item.dateKey !== action.dateKey)
    const newest = weighIns.reduce<(typeof weighIns)[number] | null>(
      (acc, item) => (acc === null || item.dateKey > acc.dateKey ? item : acc),
      null,
    )
    await saveHealthProfile({
      ...profile,
      weighIns,
      weightKg: newest ? newest.weightKg : profile.weightKg,
      weightAt: newest ? newest.createdAt : profile.weightAt,
      updatedAt: now,
    })
    return { recordId: profile.id, previous: profile }
  }

  if (action.kind === 'foodCreate') {
    const food: HealthFood = {
      id: newId(),
      code: newCode(),
      name: action.name,
      kcal: action.kcal,
      protein: action.protein,
      carbs: action.carbs,
      fat: action.fat,
      servingName: action.servingName,
      servingGrams: action.servingGrams,
      photo: null,
      tags: pickTags(action.tags),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await saveHealthFood(food)
    return { recordId: food.id }
  }

  if (action.kind === 'foodEdit') {
    const brief = data.foods.find((item) => item.deletedAt === null && item.code === action.code)
    const food = brief ? await healthFoodById(brief.id) : undefined
    if (!food || food.deletedAt !== null) throw new Error('这条食物已经不在了，刷新后再看一次。')
    const next: HealthFood = {
      ...food,
      ...(action.name === undefined ? {} : { name: action.name }),
      ...(action.kcal === undefined ? {} : { kcal: action.kcal }),
      ...(action.protein === undefined ? {} : { protein: action.protein }),
      ...(action.carbs === undefined ? {} : { carbs: action.carbs }),
      ...(action.fat === undefined ? {} : { fat: action.fat }),
      ...(action.tags === undefined ? {} : { tags: pickTags(action.tags) }),
      ...(action.servingName === undefined ? {} : { servingName: action.servingName }),
      ...(action.servingGrams === undefined ? {} : { servingGrams: action.servingGrams }),
      updatedAt: now,
    }
    await saveHealthFood(next)
    return { recordId: food.id, previous: food }
  }

  if (action.kind === 'foodDelete') {
    const food = data.foods.find((item) => item.deletedAt === null && item.code === action.code)
    if (!food) throw new Error('这条食物已经不在了，刷新后再看一次。')
    await removeHealthFood(food.id)
    return { recordId: food.id, previous: food }
  }

  if (action.kind === 'mealCreate') {
    const meal: HealthMeal = {
      id: newId(),
      name: action.name,
      items: action.items.map((item) => ({ foodId: item.foodId, grams: item.grams })),
      photo: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await saveHealthMeal(meal)
    return { recordId: meal.id }
  }

  if (action.kind === 'mealEdit') {
    const brief = data.meals.find((item) => item.deletedAt === null && item.id === action.mealId)
    const meal = brief ? await healthMealById(brief.id) : undefined
    if (!meal || meal.deletedAt !== null) throw new Error('这个套餐已经不在了，刷新后再看一次。')
    const next: HealthMeal = {
      ...meal,
      ...(action.name === undefined ? {} : { name: action.name }),
      ...(action.items === undefined
        ? {}
        : { items: action.items.map((item) => ({ foodId: item.foodId, grams: item.grams })) }),
      updatedAt: now,
    }
    await saveHealthMeal(next)
    return { recordId: meal.id, previous: meal }
  }

  if (action.kind === 'mealDelete') {
    const meal = data.meals.find((item) => item.deletedAt === null && item.id === action.mealId)
    if (!meal) throw new Error('这个套餐已经不在了，刷新后再看一次。')
    await removeHealthMeal(meal.id)
    return { recordId: meal.id, previous: meal }
  }

  if (action.kind === 'presetCreate') {
    const preset: DiaryPreset = {
      id: newId(),
      code: newCode(),
      kind: action.presetKind,
      name: action.name,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await saveDiaryPreset(preset)
    return { recordId: preset.id }
  }

  if (action.kind === 'presetEdit') {
    const preset = data.presets.find((item) => item.deletedAt === null && item.code === action.code)
    if (!preset) throw new Error('这条预设已经不在了，刷新后再看一次。')
    const next: DiaryPreset = {
      ...preset,
      ...(action.name === undefined ? {} : { name: action.name }),
      ...(action.presetKind === undefined ? {} : { kind: action.presetKind }),
      updatedAt: now,
    }
    await saveDiaryPreset(next)
    return { recordId: preset.id, previous: preset }
  }

  if (action.kind === 'presetDelete') {
    const preset = data.presets.find((item) => item.deletedAt === null && item.code === action.code)
    if (!preset) throw new Error('这条预设已经不在了，刷新后再看一次。')
    await removeDiaryPreset(preset.id)
    return { recordId: preset.id, previous: preset }
  }

  if (action.kind === 'training') {
    const record = {
      id: newId(),
      code: newCode(),
      dateKey: action.dateKey,
      time: action.time,
      kind: action.trainingKind,
      title: action.title,
      exercises: action.exercises.map((exercise) => ({
        id: newId(),
        name: exercise.name,
        kind: exercise.kind,
        muscle: exercise.muscle,
        sets: exercise.sets,
        durationMin: exercise.durationMin,
        distanceKm: exercise.distanceKm,
        note: exercise.note,
      })),
      durationMin: action.durationMin,
      kcalBurned: action.kcalBurned,
      feeling: action.feeling,
      note: action.note,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await saveHealthTraining(record)
    return { recordId: record.id }
  }

  if (action.kind === 'trainingEdit') {
    const matches = data.trainings.filter((item) => item.deletedAt === null && item.code === action.code)
    const previous = matches[0]
    if (matches.length !== 1 || !action.expectedTraining || !sameTraining(previous, action.expectedTraining)) {
      throw new Error(translate('training.editConflict'))
    }
    const edits = new Map(action.exerciseEdits?.map(({ before, after }) => [before.id, after]))
    const applied = await saveHealthTraining({
      ...previous,
      ...(edits.size ? { exercises: previous.exercises.map((exercise) => edits.get(exercise.id) ?? exercise) } : {}),
      dateKey: action.dateKey,
      ...(action.time === undefined ? {} : { time: action.time }),
      ...(action.trainingKind === undefined ? {} : { kind: action.trainingKind }),
      ...(action.title === undefined ? {} : { title: action.title }),
      ...(action.durationMin === undefined ? {} : { durationMin: action.durationMin }),
      ...(action.kcalBurned === undefined ? {} : { kcalBurned: action.kcalBurned }),
      ...(action.feeling === undefined ? {} : { feeling: action.feeling }),
      ...(action.note === undefined ? {} : { note: action.note }),
      updatedAt: now,
    }, previous.updatedAt).catch(rethrowTrainingConflict)
    return { recordId: previous.id, previous: { before: previous, applied } }
  }

  if (action.kind === 'trainingDelete') {
    const training = data.trainings.find(
      (item) => item.deletedAt === null && item.code === action.code,
    )
    if (!training) throw new Error('这次训练已经不在了，刷新后再看一次。')
    await removeHealthTraining(training.id)
    return { recordId: training.id, previous: training }
  }

  if (action.kind === 'profileCreate' || action.kind === 'profileEdit') {
    const profile = await healthProfile()
    if (action.kind === 'profileCreate' && profile) throw new Error('身体档案已经存在，刷新后再看一次。')
    if (action.kind === 'profileEdit' && !profile) throw new Error('身体档案已经不在了，刷新后再看一次。')
    const base = profile ?? emptyProfile()
    const next: HealthProfile = {
      ...base,
      ...(action.sex === undefined ? {} : { sex: action.sex }),
      ...(action.age === undefined ? {} : { age: action.age }),
      ...(action.heightCm === undefined ? {} : { heightCm: action.heightCm }),
      ...(action.weightKg === undefined ? {} : { weightKg: action.weightKg, weightAt: action.weightKg === base.weightKg ? base.weightAt : now }),
      ...(action.activity === undefined ? {} : { activity: action.activity }),
      ...(action.tdee === undefined ? {} : { tdee: action.tdee }),
      ...(action.targetKcal === undefined ? {} : { targetKcal: action.targetKcal }),
      ...(action.proteinTarget === undefined ? {} : { proteinTarget: action.proteinTarget }),
      ...(action.idealBedtime === undefined ? {} : { idealBedtime: action.idealBedtime }),
      ...(action.idealWakeTime === undefined ? {} : { idealWakeTime: action.idealWakeTime }),
      ...(action.note === undefined ? {} : { note: action.note }),
      updatedAt: now,
    }
    const saved = await saveHealthProfile(next)
    return {
      recordId: saved.id,
      previous: profile ?? { createdProfile: saved },
    }
  }

  if (action.kind === 'profileDelete') {
    const profile = await healthProfile()
    if (!profile) throw new Error('身体档案已经不在了，刷新后再看一次。')
    if (profile.updatedAt !== action.expectedUpdatedAt || profile.weighIns.length !== action.weighCount) {
      throw new Error('身体档案已变化，请重新读取后再删除。')
    }
    await deleteHealthProfile()
    return { recordId: profile.id, previous: profile }
  }

  if (action.kind === 'weatherEdit') {
    const previous = data.days.find((item) => item.dateKey === action.dateKey) ?? null
    await setWeather(action.dateKey, action.weather)
    return { recordId: null, previous }
  }

  if (action.kind === 'memoryEdit') {
    const previous = currentMemory(action)
    const saved = updateMemory(previous.id, {
      ...(action.newText === undefined ? {} : { text: action.newText }),
      ...(action.memoryKind === undefined ? {} : { kind: action.memoryKind }),
    }, previous.updatedAt)
    if (!saved) throw new Error(translate('assistant.memoryTargetUnavailable'))
    return { recordId: previous.id, previous: { memory: previous, appliedAt: saved.updatedAt } }
  }

  if (action.kind === 'memoryDelete') {
    const previous = currentMemory(action)
    removeMemory(previous.id)
    return { recordId: previous.id, previous }
  }

  if (action.kind === 'memory') {
    const before = loadMemories().find(
      (item) => item.text.toLowerCase() === action.text.toLowerCase(),
    )
    const result = addMemory({
      text: action.text,
      kind: action.memoryKind,
      source: 'assistant',
    })
    if (!result) throw new Error('记忆内容为空')
    return { recordId: result.memory.id, previous: before ?? null }
  }

  if (action.kind === 'finance') {
    const entry = {
      id: newId(),
      code: newCode(),
      dateKey: action.dateKey,
      time: new Date(now).toTimeString().slice(0, 8),
      kind: action.direction,
      category: action.category,
      name: action.name,
      amount: action.amount,
      photos: [],
      note: action.note,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await addFinance(entry)
    return { recordId: entry.id }
  }

  if (action.kind === 'stamp') {
    const stamp = await addStamp(action.dateKey)
    await updateStamp(stamp.id, { time: action.time, content: action.content })
    return { recordId: stamp.id }
  }

  if (action.kind === 'diary') {
    const entry = await createEntry(action.dateKey)
    await updateContent(entry.id, action.content, [])
    return { recordId: entry.id }
  }

  if (action.kind === 'sleep') {
    const next: HealthSleep = {
          id: newId(),
          code: newCode(),
          dateKey: action.dateKey,
          bedtime: action.bedtime,
          wakeTime: action.wakeTime,
          quality: action.quality,
          deepMinutes: null,
          lightMinutes: null,
          remMinutes: null,
          wakeEvents: [],
          naps: [],
          wakeCount: null,
          wakeMinutes: null,
          note: action.note,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        }
    await saveHealthSleep(next, null)
    return { recordId: next.id, previous: null }
  }

  if (action.kind === 'weigh' || action.kind === 'weighEdit') {
    const profile = await healthProfile()
    if (!profile) throw new Error('还没有身体档案，先补几项基本信息再记体重。')
    const existing = profile.weighIns.find((item) => item.dateKey === action.dateKey)
    const target = action.kind === 'weighEdit' ? action.newDate ?? action.dateKey : action.dateKey
    if (!isDateKey(target)) throw new Error(translate('assistant.dateMove.invalid'))
    if ((action.kind === 'weigh' || target !== action.dateKey) && profile.weighIns.some((row) => row.dateKey === target)) {
      throw new Error(translate('assistant.dateMove.weightOccupied', { date: target }))
    }
    if (action.kind === 'weighEdit' && (!existing || existing.weightKg !== action.previousKg ||
      (action.createdAt !== undefined && existing.createdAt !== action.createdAt))) {
      throw new Error(translate('assistant.dateMove.stale'))
    }
    const weighIns = [
      { dateKey: target, weightKg: action.weightKg, createdAt: existing?.createdAt ?? now },
      ...profile.weighIns.filter((item) => item.dateKey !== action.dateKey),
    ].sort((a, b) => b.dateKey.localeCompare(a.dateKey)).slice(0, 120)
    const latest = weighIns[0]
    const saved = await saveHealthProfile({
      ...profile, weightKg: latest.weightKg, weightAt: latest.createdAt, weighIns,
    }, profile.updatedAt)
    return { recordId: profile.id, previous: { profile, appliedAt: saved.updatedAt, guarded: true } }
  }

  if (action.mealId) {
    if (action.foodId) throw new Error(translate('assistant.mealMixedReplacement'))
    checkMeal(data, { ...action, mealId: action.mealId })
  }
  const intake = {
    id: newId(),
    code: newCode(),
    dateKey: action.dateKey,
    time: action.time,
    foodId: action.foodId,
    name: action.name,
    grams: action.grams,
    kcal: action.kcal,
    protein: action.protein,
    carbs: action.carbs,
    fat: action.fat,
    source: action.foodId || action.mealId ? ('library' as const) : ('manual' as const),
    mealId: action.mealId ?? null,
    components: action.components ?? null,
    tdeeSnapshot: null,
    targetKcalSnapshot: null,
    proteinTargetSnapshot: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }
  await addIntake(intake)
  return { recordId: intake.id }
}

/** 撤回一条已经写入的动作；找不到原记录时安静结束，不弹一堆「已经没了」 */
export async function undoAssistantAction(action: AssistantAction, done: ActionDone) {
  if (action.kind === 'restoreRecord') {
    const data = await exportAllData()
    const row = restoreRows(data, action.recordKind).find((item) => item.id === action.id)
    if (done.recordId !== action.id || typeof done.previous !== 'string' || !row || row.deletedAt !== null ||
      (action.recordKind === 'food' && data.meals.some((meal) => meal.deletedAt === null && meal.items.some((item) => item.foodId === row.id))) ||
      await restoreFingerprint(row) !== done.previous) {
      throw new Error(translate('assistant.restoreUnavailable'))
    }
    await trashRepos[action.recordKind][1](row.id)
    return
  }
  if (action.kind === 'scheduleCreate') {
    if (done.recordId) await removeSchedule(done.recordId)
    return
  }
  if (action.kind === 'scheduleCheckIn') {
    const { dateKey } = action
    const item = (await assistantData()).schedules.find((row) => row.id === action.id && row.code === action.code && row.deletedAt === null)
    const snapshot = done.previous as { checkIn: ReturnType<typeof checkInFor>; applied: ReturnType<typeof checkInFor>; done: boolean; doneAt: number | null } | undefined
    if (!item || !snapshot || done.recordId !== action.id || !occursOn(item, dateKey) || !isDoneOn(item, dateKey) ||
      JSON.stringify(checkInFor(item, dateKey)) !== JSON.stringify(snapshot.applied)) {
      throw new Error(translate('assistant.checkInUnavailable'))
    }
    await saveSchedule({
      ...item,
      ...donePatch(item, dateKey, snapshot.done),
      ...(item.repeat === 'none' ? { doneAt: snapshot.doneAt } : {}),
      checkIns: [...(item.checkIns ?? []).filter((entry) => entry.dateKey !== dateKey), ...(snapshot.checkIn ? [snapshot.checkIn] : [])]
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
      updatedAt: Date.now(),
    }, item.updatedAt)
    return
  }
  if (action.kind === 'recordPhotoAttach') return undoRecordPhotos(action, done)
  if (action.kind === 'scheduleEdit') {
    const previous = done.previous as ScheduleItem | null
    if (previous) await saveSchedule(previous)
    return
  }
  if (action.kind === 'scheduleDelete') {
    if (done.recordId) await restoreSchedule(done.recordId)
    return
  }
  if (action.kind === 'memory') {
    const previous = done.previous as {
      id?: string
      text?: string
      kind?: AssistantMemoryKind
    } | null
    if (previous && previous.id && previous.text) {
      updateMemory(previous.id, { text: previous.text, kind: previous.kind })
    } else if (done.recordId) {
      removeMemory(done.recordId)
    }
    return
  }

  if (action.kind === 'diaryEdit') {
    const previous = done.previous as DiaryEntry | null
    if (previous) await updateContent(previous.id, previous.content, previous.images, action.newDate ? previous.dateKey : undefined)
    return
  }

  if (action.kind === 'stampEdit') {
    const previous = done.previous as DiaryStamp | null
    if (previous) await updateStamp(previous.id, { time: previous.time, content: previous.content, ...(action.newDate ? { dateKey: previous.dateKey } : {}) })
    return
  }

  if (action.kind === 'financeEdit') {
    const previous = done.previous as FinanceEntry | null
    if (previous) await saveFinance(previous)
    return
  }

  if (action.kind === 'financeDelete') {
    if (done.recordId) await restoreFinance(done.recordId)
    return
  }

  if (action.kind === 'stampDelete') {
    if (done.recordId) await restoreStamp(done.recordId)
    return
  }

  if (action.kind === 'intakeDelete') {
    if (done.recordId) await restoreIntake(done.recordId)
    return
  }

  if (action.kind === 'sleepDelete') {
    if (done.recordId) await restoreHealthSleep(done.recordId)
    return
  }

  if (action.kind === 'weigh' || action.kind === 'weighEdit') {
    const snapshot = done.previous as { profile: HealthProfile; appliedAt: number; guarded?: boolean } | HealthProfile | null
    const previous = snapshot && 'profile' in snapshot ? snapshot.profile : snapshot
    const appliedAt = snapshot && 'profile' in snapshot ? snapshot.appliedAt : null
    const current = await healthProfile()
    if (snapshot && 'profile' in snapshot && snapshot.guarded) {
      if (!current || current.updatedAt !== appliedAt) throw new Error(translate('assistant.dateMove.stale'))
      await saveHealthProfile(snapshot.profile, current.updatedAt)
      return
    }
    if (!current) {
      if (previous) await saveHealthProfile(previous)
      return
    }
    if (!previous) return
    const restored = undoWeighWrite(current, previous, action.dateKey, action.weightKg, appliedAt, Date.now())
    if (restored) await saveHealthProfile(restored)
    return
  }

  if (action.kind === 'diaryDelete') {
    if (done.recordId) await restoreEntry(done.recordId)
    return
  }

  if (action.kind === 'intakeEdit') {
    const snapshot = done.previous as { intake: HealthIntake; appliedAt: number } | null
    if (!snapshot || !('intake' in snapshot)) throw new Error(translate('assistant.dateMove.stale'))
    await saveIntake(snapshot.intake, snapshot.appliedAt)
    return
  }

  if (action.kind === 'sleepEdit') {
    const snapshot = done.previous as { sleep: HealthSleep; appliedAt: number } | HealthSleep | null
    if (!snapshot) return
    const previous = 'sleep' in snapshot ? snapshot.sleep : snapshot
    const target = action.newDate ?? action.dateKey
    const current = await sleepOfDay(target)
    if (!current || current.id !== previous.id || ('sleep' in snapshot && current.updatedAt !== snapshot.appliedAt)) {
      throw new Error(translate('assistant.dateMove.stale'))
    }
    await saveHealthSleep(previous, { dateKey: target, updatedAt: current.updatedAt })
    return
  }

  if (action.kind === 'weighDelete') {
    const previous = done.previous as HealthProfile | null
    const current = await healthProfile()
    if (!current) {
      if (previous) await saveHealthProfile(previous)
      return
    }
    const removed = previous?.weighIns.find((item) => item.dateKey === action.dateKey)
    if (!removed || current.weighIns.some((item) => item.dateKey === action.dateKey)) return
    const weighIns = [removed, ...current.weighIns].sort((a, b) => b.createdAt - a.createdAt).slice(0, 120)
    await saveHealthProfile({
      ...current,
      weighIns,
      weightKg: weighIns[0]?.weightKg ?? current.weightKg,
      weightAt: weighIns[0]?.createdAt ?? current.weightAt,
      updatedAt: Date.now(),
    })
    return
  }

  if (action.kind === 'foodCreate') {
    if (done.recordId) await removeHealthFood(done.recordId)
    return
  }

  if (action.kind === 'foodEdit') {
    const previous = done.previous as HealthFood | null
    if (previous) await saveHealthFood(previous)
    return
  }

  if (action.kind === 'foodDelete') {
    if (done.recordId) await restoreHealthFood(done.recordId)
    return
  }

  if (action.kind === 'mealCreate') {
    if (done.recordId) await removeHealthMeal(done.recordId)
    return
  }

  if (action.kind === 'mealEdit') {
    const previous = done.previous as HealthMeal | null
    if (previous) await saveHealthMeal(previous)
    return
  }

  if (action.kind === 'mealDelete') {
    if (done.recordId) await restoreHealthMeal(done.recordId)
    return
  }

  if (action.kind === 'presetCreate') {
    if (done.recordId) await removeDiaryPreset(done.recordId)
    return
  }

  if (action.kind === 'presetEdit') {
    const previous = done.previous as DiaryPreset | null
    if (previous) await saveDiaryPreset(previous)
    return
  }

  if (action.kind === 'presetDelete') {
    if (done.recordId) await restoreDiaryPreset(done.recordId)
    return
  }

  if (action.kind === 'training') {
    if (done.recordId) await removeHealthTraining(done.recordId)
    return
  }

  if (action.kind === 'trainingEdit') {
    const snapshot = done.previous as { before?: HealthTraining; applied?: HealthTraining } | undefined
    const current = (await assistantData()).trainings.find((item) => item.id === done.recordId)
    if (!current || !snapshot?.before || !snapshot.applied || !sameTraining(current, snapshot.applied)) {
      throw new Error(translate('training.editConflict'))
    }
    await saveHealthTraining(snapshot.before, current.updatedAt).catch(rethrowTrainingConflict)
    return
  }

  if (action.kind === 'trainingDelete') {
    if (done.recordId) await restoreHealthTraining(done.recordId)
    return
  }

  if (action.kind === 'profileEdit') {
    const previous = done.previous as HealthProfile | null
    if (previous) await saveHealthProfile(previous)
    return
  }

  if (action.kind === 'profileCreate') {
    const current = await healthProfile()
    const created = (done.previous as { createdProfile?: HealthProfile } | undefined)?.createdProfile
    if (current && created && JSON.stringify(current) === JSON.stringify(created)) await deleteHealthProfile()
    else throw new Error('身体档案已变化，不能直接撤销创建。')
    return
  }

  if (action.kind === 'profileDelete') {
    const previous = done.previous as HealthProfile | null
    if (!previous) return
    if (await healthProfile()) throw new Error('已经有新的身体档案，不能覆盖恢复。')
    await saveHealthProfile(previous)
    return
  }

  if (action.kind === 'weatherEdit') {
    const previous = done.previous as DiaryDay | null
    await setWeather(action.dateKey, previous?.weather ?? '')
    return
  }

  if (action.kind === 'memoryEdit') {
    const snapshot = done.previous as { memory: AssistantMemory; appliedAt: number } | null
    if (!snapshot || !('memory' in snapshot) || !updateMemory(snapshot.memory.id, {
      text: snapshot.memory.text, kind: snapshot.memory.kind,
    }, snapshot.appliedAt)) throw new Error(translate('assistant.memoryTargetUnavailable'))
    return
  }

  if (action.kind === 'memoryDelete') {
    const previous = done.previous as AssistantMemory | null
    if (previous && !restoreMemory(previous)) throw new Error(translate('assistant.memoryTargetUnavailable'))
    return
  }

  if (!done.recordId) return
  if (action.kind === 'finance') await removeFinance(done.recordId)
  else if (action.kind === 'stamp') await removeStamp(done.recordId)
  else if (action.kind === 'diary') await removeEntry(done.recordId)
  else if (action.kind === 'intake') await removeIntake(done.recordId)
  else if (action.kind === 'sleep') {
    const previous = done.previous as HealthSleep | null
    if (previous) await saveHealthSleep(previous)
    else await removeHealthSleep(done.recordId)
  }
}
