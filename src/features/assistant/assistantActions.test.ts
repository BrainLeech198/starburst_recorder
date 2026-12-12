import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { db } from '@/core/db/db'
import { assistantData } from '@/features/health/healthRepo'
import { buildAssistantAction, executeAssistantAction, undoAssistantAction } from './assistantActions'
import { loadMemories } from './assistantMemory'

vi.hoisted(() => { vi.stubGlobal('window', globalThis) })

const today = '2026-10-28'
const timestamps = { createdAt: 1, updatedAt: 2, deletedAt: null }
const food = {
  ...timestamps, id: 'food', code: 'f000001', name: 'Rice', kcal: 130,
  protein: 2, carbs: 28, fat: 0, servingName: null, servingGrams: null, photo: null, tags: ['pantry'],
}

async function build(name: string, args: Record<string, unknown>) {
  const result = buildAssistantAction(name, args, { data: await assistantData(), today, memories: loadMemories() })
  if (!result.ok) throw new Error(result.error)
  return result.action
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all([db.healthFoods.clear(), db.healthMeals.clear(), db.healthIntakes.clear()])
})

it('writes a meal snapshot, preserves it on time edits, and undoes a food replacement', async () => {
  await db.healthFoods.put(food)
  await db.healthMeals.put({ ...timestamps, id: 'meal', name: 'Lunch', photo: null, items: [{ foodId: food.id, grams: 100 }] })
  const done = await executeAssistantAction(await build('add_intake', { mealId: 'meal' }))
  const original = (await db.healthIntakes.get(done.recordId!))!
  expect(original).toMatchObject({ mealId: 'meal', foodId: null, kcal: 130, components: [{ foodId: 'food', grams: 100 }] })
  await db.healthFoods.update(food.id, { kcal: 200 })
  await executeAssistantAction(await build('update_intake', { code: original.code, time: '12:00' }))
  expect(await db.healthIntakes.get(original.id)).toMatchObject({ time: '12:00', kcal: 130, components: original.components })
  const replace = await build('update_intake', { code: original.code, foodId: food.id })
  const replaced = await executeAssistantAction(replace)
  expect(await db.healthIntakes.get(original.id)).toMatchObject({ mealId: null, components: null, foodId: 'food', kcal: 200 })
  await undoAssistantAction(replace, replaced)
  expect(await db.healthIntakes.get(original.id)).toMatchObject({ mealId: 'meal', components: original.components, kcal: 130 })
})

it('rejects a meal proposal after its ingredient nutrition changes', async () => {
  await db.healthFoods.put(food)
  await db.healthMeals.put({ ...timestamps, id: 'meal', name: 'Lunch', photo: null, items: [{ foodId: food.id, grams: 100 }] })
  const action = await build('add_intake', { mealId: 'meal' })
  await db.healthFoods.update(food.id, { kcal: 200 })
  await expect(executeAssistantAction(action)).rejects.toThrow()
  expect(await db.healthIntakes.count()).toBe(0)
})

it('keeps intake nutrition and identity on a date-only move and refuses stale undo', async () => {
  await db.healthFoods.put(food)
  await db.healthMeals.put({ ...timestamps, id: 'meal', name: 'Lunch', photo: null, items: [{ foodId: food.id, grams: 100 }] })
  const first = await executeAssistantAction(await build('add_intake', { mealId: 'meal' }))
  const original = (await db.healthIntakes.get(first.recordId!))!
  const move = await build('update_intake', { code: original.code, newDate: '2026-10-27' })
  const moved = await executeAssistantAction(move)
  expect(await db.healthIntakes.get(original.id)).toMatchObject({ dateKey: '2026-10-27', createdAt: original.createdAt, components: original.components, kcal: original.kcal })
  await db.healthIntakes.update(original.id, { time: '15:00', updatedAt: Date.now() + 1000 })
  await expect(undoAssistantAction(move, moved)).rejects.toThrow()
  expect(await db.healthIntakes.get(original.id)).toMatchObject({ dateKey: '2026-10-27', time: '15:00' })
})

it('backs up a single schedule occurrence and undoes it without removing another day', async () => {
  const created = await executeAssistantAction(await build('add_schedule', {
    title: 'Walk', date: '2026-10-01', repeat: 'daily', endDate: '2026-10-31',
  }))
  const id = created.recordId!
  try {
    const item = (await db.schedules.get(id))!
    const first = await build('check_in_schedule', { code: item.code, date: '2026-10-25', note: 'first', recordedAt: '2026-10-26T09:30:00+08:00' })
    const done = await executeAssistantAction(first)
    const second = await build('check_in_schedule', { code: item.code, date: '2026-10-26', note: 'second' })
    await executeAssistantAction(second)
    expect((await db.schedules.get(id))?.checkIns).toMatchObject([
      { dateKey: '2026-10-25', note: 'first', recordedAt: Date.parse('2026-10-26T09:30:00+08:00') },
      { dateKey: '2026-10-26', note: 'second' },
    ])
    await undoAssistantAction(first, JSON.parse(JSON.stringify(done)))
    expect(await db.schedules.get(id)).toMatchObject({ doneDays: ['2026-10-26'], checkIns: [{ dateKey: '2026-10-26', note: 'second' }] })
  } finally {
    await db.schedules.delete(id)
  }
})

it('attaches only resolved photos to an empty food slot and can undo after reload', async () => {
  await db.healthFoods.put(food)
  const dataUrl = 'data:image/png;base64,AAAA'
  const result = buildAssistantAction('attach_record_photo', { target: 'food', code: food.code, attachmentRefs: ['image-1'] }, {
    data: await assistantData(), today, submittedImages: { sessionId: 's', messageId: 'm', images: [{ ref: 'image-1', name: 'food.png' }] },
  })
  if (!result.ok) throw new Error(result.error)
  await expect(executeAssistantAction(result.action)).rejects.toThrow()
  expect((await db.healthFoods.get(food.id))?.photo).toBeNull()
  const done = await executeAssistantAction(result.action, () => [dataUrl])
  expect(await db.healthFoods.get(food.id)).toMatchObject({ photo: dataUrl, tags: ['pantry'] })
  await expect(executeAssistantAction(result.action, () => [dataUrl])).rejects.toThrow()
  await undoAssistantAction(result.action, JSON.parse(JSON.stringify(done)))
  expect((await db.healthFoods.get(food.id))?.photo).toBeNull()
})

it('preserves omitted tags and clears explicit empty tags in storage', async () => {
  await db.healthFoods.put(food)
  await executeAssistantAction(await build('update_food', { code: food.code, name: 'Brown rice' }))
  expect((await db.healthFoods.get(food.id))?.tags).toEqual(['pantry'])
  await executeAssistantAction(await build('update_food', { code: food.code, tags: [] }))
  expect((await db.healthFoods.get(food.id))?.tags).toEqual([])
})

it('updates and deletes one same-text memory by ID and undoes deletion with the same ID', async () => {
  const rows = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => rows.get(key) ?? null, setItem: (key: string, value: string) => rows.set(key, value) })
  const memory = { id: 'first', kind: 'fact', text: 'same', source: 'user', createdAt: 1, updatedAt: 2 }
  rows.set('sb_assistant_memories', JSON.stringify([memory, { ...memory, id: 'second' }]))
  await executeAssistantAction(await build('update_memory', { id: 'second', kind: 'habit' }))
  expect(loadMemories()).toMatchObject([{ id: 'first', kind: 'fact' }, { id: 'second', kind: 'habit' }])
  const remove = await build('delete_memory', { id: 'second' })
  const done = await executeAssistantAction(remove)
  expect(loadMemories().map((item) => item.id)).toEqual(['first'])
  await undoAssistantAction(remove, done)
  expect(loadMemories().find((item) => item.id === 'second')).toMatchObject({ text: 'same', kind: 'habit' })
})

it('refuses ID-less memory cards and does not undo over a later memory edit', async () => {
  const rows = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => rows.get(key) ?? null, setItem: (key: string, value: string) => rows.set(key, value) })
  rows.set('sb_assistant_memories', JSON.stringify([{ id: 'one', kind: 'fact', text: 'same', source: 'user', createdAt: 1, updatedAt: 2 }]))
  await expect(executeAssistantAction({ kind: 'memoryDelete', text: 'same', memoryKind: 'fact' })).rejects.toThrow()
  const action = await build('update_memory', { id: 'one', kind: 'habit' })
  const done = await executeAssistantAction(action)
  await executeAssistantAction(await build('update_memory', { id: 'one', kind: 'goal' }))
  await expect(undoAssistantAction(action, done)).rejects.toThrow()
  expect(loadMemories()).toMatchObject([{ id: 'one', kind: 'goal' }])
})

it('rejects stale or conflicting restores, preserves identity, and refuses undo after changes', async () => {
  await db.healthFoods.put({ ...food, deletedAt: 10 })
  const action = await build('restore_record', { kind: 'food', code: food.code })
  await db.healthFoods.update(food.id, { deletedAt: 11 })
  await expect(executeAssistantAction(action)).rejects.toThrow()
  await db.healthFoods.update(food.id, { deletedAt: 10 })
  await db.healthFoods.put({ ...food, id: 'other', code: 'f000002' })
  await expect(executeAssistantAction(action)).rejects.toThrow()
  await db.healthFoods.delete('other')
  const done = await executeAssistantAction(action)
  expect(await db.healthFoods.get(food.id)).toEqual(food)
  await undoAssistantAction(action, done)
  expect((await db.healthFoods.get(food.id))?.deletedAt).not.toBeNull()
  const next = await build('restore_record', { kind: 'food', code: food.code })
  const restored = await executeAssistantAction(next)
  await db.healthFoods.update(food.id, { photo: 'data:image/png;base64,AAAA' })
  await expect(undoAssistantAction(next, restored)).rejects.toThrow()
  expect((await db.healthFoods.get(food.id))?.deletedAt).toBeNull()
})
