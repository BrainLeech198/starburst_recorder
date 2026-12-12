import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/platform/desktop', () => ({ desktopBridge: () => undefined }))

beforeEach(() => { vi.stubGlobal('window', new EventTarget()) })
afterEach(() => { vi.unstubAllGlobals() })
import { db } from '@/core/db/db'
import type { HealthTraining } from '@/core/db/schema'
import { saveHealthTraining, trainingOfDay } from '@/features/training/trainingRepo'
import { assistantData } from '@/features/health/healthRepo'
import { buildAssistantAction, executeAssistantAction, undoAssistantAction } from './assistantActions'

const set = { reps: 10, weightKg: 50, rpe: 7, restSec: null, durationSec: null }
const exercise = { id: 'ex-1', name: 'Bench', kind: 'strength' as const, muscle: 'chest', note: '', sets: [set], durationMin: null, distanceKm: null }
const record: HealthTraining = { id: 't1', code: 't000001', dateKey: '2026-11-12', time: '12:00:00', kind: 'strength', title: '', note: '',
  exercises: [exercise, { ...exercise, id: 'ex-2' }], durationMin: null, feeling: null, kcalBurned: null, createdAt: 1, updatedAt: 1, deletedAt: null }

beforeEach(async () => { await db.delete(); await db.open() })
afterEach(async () => { await db.delete() })

async function proposal() {
  const previous = await saveHealthTraining(record)
  const result = buildAssistantAction('update_training', { code: record.code, exercisePatches: [{ id: exercise.id, name: 'Incline', sets: [{ index: 1, weightKg: 55 }] }] },
    { data: await assistantData(), today: record.dateKey, now: 1 })
  if (!result.ok) throw new Error(result.error)
  return { previous, action: JSON.parse(JSON.stringify(result.action)) as typeof result.action }
}

async function current() { return (await trainingOfDay(record.dateKey))[0] }

it('persists explicit load modes after assistant confirmation without inferring a legacy mode', async () => {
  const result = buildAssistantAction('add_training', {
    date: record.dateKey,
    exercises: [{ name: 'Pull-up', sets: [
      { reps: 8, weightKg: 25, loadMode: 'assisted' },
      { reps: 5, weightKg: 10, loadMode: 'bodyweight' },
      { reps: 4, weightKg: 15, loadMode: 'weighted' },
      { reps: 3, weightKg: 12 },
    ] }],
  }, { data: await assistantData(), today: record.dateKey, now: 1 })
  if (!result.ok) throw new Error(result.error)
  await executeAssistantAction(JSON.parse(JSON.stringify(result.action)))
  const sets = (await current()).exercises[0].sets
  expect(sets.map(({ loadMode, weightKg, reps }) => [loadMode, weightKg, reps])).toEqual([
    ['assisted', 25, 8], ['bodyweight', null, 5], ['weighted', 15, 4], [undefined, 12, 3],
  ])
})

it('allows only one training write for the same revision', async () => {
  const before = await saveHealthTraining(record)
  const writes = await Promise.allSettled([
    saveHealthTraining({ ...before, note: 'first' }, before.updatedAt),
    saveHealthTraining({ ...before, note: 'second' }, before.updatedAt),
  ])
  expect(writes.map(({ status }) => status)).toEqual(['fulfilled', 'rejected'])
  expect(await current()).toMatchObject({ note: 'first' })
  expect((await current()).updatedAt).toBeGreaterThan(before.updatedAt)
  await db.healthTrainings.update(record.id, { deletedAt: Date.now() })
  await expect(saveHealthTraining(before, (await db.healthTrainings.get(record.id))!.updatedAt)).rejects.toThrow('STALE_TRAINING')
})

describe('assistant training edit', () => {
  it('switches to bodyweight, clears the prior load, and preserves the legacy mode on undo', async () => {
    await saveHealthTraining(record)
    const data = await assistantData()
    const build = (patch: Record<string, unknown>) => buildAssistantAction('update_training', {
      code: record.code, exercisePatches: [{ id: exercise.id, sets: [{ index: 1, ...patch }] }],
    }, { data, today: record.dateKey })
    expect(build({ loadMode: 'unknown' }).ok).toBe(false)
    expect(build({ loadMode: 'bodyweight', weightKg: 20 }).ok).toBe(false)
    const result = build({ loadMode: 'bodyweight', rpe: null })
    if (!result.ok) throw new Error(result.error)
    const done = await executeAssistantAction(result.action)
    expect((await current()).exercises[0].sets[0]).toEqual({ ...set, loadMode: 'bodyweight', weightKg: null, rpe: null })
    await undoAssistantAction(result.action, done)
    expect((await current()).exercises[0].sets[0]).toEqual(set)
  })

  it('patches the same record and restores only if the applied snapshot is still current', async () => {
    const { action, previous } = await proposal()
    const done = await executeAssistantAction(action)
    expect(await current()).toMatchObject({ id: previous.id, code: previous.code, createdAt: previous.createdAt,
      exercises: [{ ...exercise, name: 'Incline', sets: [{ ...set, weightKg: 55 }] }, previous.exercises[1]] })
    await undoAssistantAction(action, JSON.parse(JSON.stringify(done)))
    expect(await current()).toMatchObject({ exercises: previous.exercises })
    const next = await proposal()
    const laterDone = await executeAssistantAction(next.action)
    await saveHealthTraining({ ...(await current()), note: 'newer edit' })
    await expect(undoAssistantAction(next.action, laterDone)).rejects.toThrow()
    expect((await current()).note).toBe('newer edit')
  })

  it('rejects a stale proposal instead of overwriting a later edit', async () => {
    const { action, previous } = await proposal()
    await saveHealthTraining({ ...previous, note: 'newer edit' })
    await expect(executeAssistantAction(action)).rejects.toThrow(/refresh|刷新/i)
    expect((await current()).note).toBe('newer edit')
  })
})
