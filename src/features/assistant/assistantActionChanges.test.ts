import { describe, expect, it } from 'vitest'
import type { BackupData } from '@/core/db/store'
import { buildAssistantActionChanges, updateAssistantActionChanges } from './assistantActionChanges'
import type { AssistantAction } from './assistantActionBuild'

function emptyData(): BackupData {
  return {
    entries: [], stamps: [], days: [], presets: [], schedules: [], profile: null,
    foods: [], meals: [], intakes: [], sleeps: [], trainings: [], finance: [],
  }
}

describe('assistant action change preview', () => {
  it('shows before and after for the identified exercise and set', () => {
    const set = { reps: 10, weightKg: 50, durationSec: null, restSec: null, rpe: 7 }
    const before = { id: 'ex-1', name: 'Bench', kind: 'strength' as const, muscle: 'chest', note: '', durationMin: null, distanceKm: null, sets: [set] }
    const old = { id: 't1', code: 't000001', dateKey: '2026-11-12', time: '12:00:00', kind: 'strength' as const,
      title: '', durationMin: null, kcalBurned: null, feeling: null, note: '', createdAt: 1, updatedAt: 1, deletedAt: null, exercises: [before] }
    const data = emptyData()
    data.trainings.push(old)
    const action: AssistantAction = { kind: 'trainingEdit', code: old.code, dateKey: old.dateKey, expectedTraining: old,
      exerciseEdits: [{ before, after: { ...before, name: 'Incline bench', sets: [{ ...set, weightKg: 55, rpe: null }] } }] }
    expect(buildAssistantActionChanges(action, data)).toEqual([
      { field: 'training.exerciseName', context: 'ex-1', before: 'Bench', after: 'Incline bench' },
      { field: 'training.weightKg', context: 'Bench [ex-1] #1', before: '50', after: '55' },
      { field: 'training.rpe', context: 'Bench [ex-1] #1', before: '7', after: '—' },
    ])
  })

  it('captures only changed finance fields as before/after values', () => {
    const data = emptyData()
    data.finance.push({
      id: 'finance-1', code: 'f000001', dateKey: '2026-11-12', time: '12:00:00',
      kind: 'expense', category: 'food', name: '午餐', amount: 28, photos: [],
      note: '和同事', createdAt: 1, updatedAt: 1, deletedAt: null,
    })
    const action: AssistantAction = {
      kind: 'financeEdit', code: 'f000001', dateKey: '2026-11-12', amount: 32,
    }

    expect(buildAssistantActionChanges(action, data)).toEqual([
      { field: 'assistant.edit.amount', before: '28', after: '32' },
    ])
  })

  it('keeps full diary text in the durable preview', () => {
    const data = emptyData()
    data.entries.push({
      id: 'diary-1', code: 'd000001', dateKey: '2026-11-12', createdAt: 1,
      updatedAt: 1, content: '原来的内容', images: [], tags: [], deletedAt: null,
    })
    const action: AssistantAction = {
      kind: 'diaryEdit', code: 'd000001', dateKey: '2026-11-12', content: '整理后的内容',
    }

    expect(buildAssistantActionChanges(action, data)).toEqual([
      { field: 'assistant.edit.content', before: '原来的内容', after: '整理后的内容' },
    ])
  })

  it('updates the after value if the user edits the proposal in the card', () => {
    const changes = [{ field: 'assistant.edit.amount' as const, before: '28', after: '32' }]
    const next: AssistantAction = {
      kind: 'financeEdit', code: 'f000001', dateKey: '2026-11-12', amount: 35,
    }

    expect(updateAssistantActionChanges(changes, next)).toEqual([
      { field: 'assistant.edit.amount', before: '28', after: '35' },
    ])
  })

  it('keeps food and meal before/after previews in sync with inline edits', () => {
    const foodChanges = [
      { field: 'assistant.change.protein' as const, before: '4', after: '5' },
    ]
    const nextFood: AssistantAction = {
      kind: 'foodEdit', code: 'a000001', protein: 6,
    }
    expect(updateAssistantActionChanges(foodChanges, nextFood)).toEqual([
      { field: 'assistant.change.protein', before: '4', after: '6' },
    ])

    const mealChanges = [
      { field: 'assistant.change.components' as const, before: '鸡蛋 50g', after: '鸡蛋 60g' },
    ]
    const nextMeal: AssistantAction = {
      kind: 'mealEdit', mealId: 'meal-1',
      items: [{ foodId: 'egg', name: '鸡蛋', grams: 75 }],
    }
    expect(updateAssistantActionChanges(mealChanges, nextMeal)).toEqual([
      { field: 'assistant.change.components', before: '鸡蛋 50g', after: '鸡蛋 75g' },
    ])
  })
})
