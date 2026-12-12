import type { AssistantDataSource } from '@/core/db/store'
import type { MessageKey } from '@/shared/i18n/messages/zh'

export const RESTORE_KINDS = {
  diary: 'data.conflictKindEntry', stamp: 'data.conflictKindStamp',
  preset: 'data.conflictKindPreset', schedule: 'data.conflictKindSchedule',
  food: 'data.conflictKindFood', meal: 'data.conflictKindMeal',
  intake: 'data.conflictKindIntake', sleep: 'data.conflictKindSleep',
  training: 'data.conflictKindTraining', finance: 'data.conflictKindFinance',
} as const satisfies Record<string, MessageKey>

export type RestoreKind = keyof typeof RESTORE_KINDS

export function isRestoreKind(value: unknown): value is RestoreKind {
  return typeof value === 'string' && Object.hasOwn(RESTORE_KINDS, value)
}

export function restoreRows(data: AssistantDataSource, kind: RestoreKind) {
  switch (kind) {
    case 'diary': return data.entries
    case 'stamp': return data.stamps
    case 'preset': return data.presets
    case 'schedule': return data.schedules
    case 'food': return data.foods
    case 'meal': return data.meals
    case 'intake': return data.intakes
    case 'sleep': return data.sleeps
    case 'training': return data.trainings
    case 'finance': return data.finance
  }
}

type TrashRow = ReturnType<typeof restoreRows>[number]

export function restoreCandidate(data: AssistantDataSource, kind: RestoreKind, code: string) {
  const rows: TrashRow[] = restoreRows(data, kind)
  const matches = rows.filter((row) => ('code' in row ? row.code : row.id) === code)
  if (matches.length !== 1 || matches[0].deletedAt === null) return null
  const row = matches[0]
  const active = rows.filter((other) => other.deletedAt === null)
  const sameName = (other: TrashRow) => 'name' in row && 'name' in other &&
    other.name.toLowerCase() === row.name.toLowerCase()
  if ((kind === 'food' || kind === 'meal') && active.some(sameName)) return null
  if (kind === 'preset' && 'kind' in row && active.some((other) =>
    'kind' in other && other.kind === row.kind && sameName(other))) return null
  if (kind === 'sleep' && 'dateKey' in row && active.some((other) =>
    'dateKey' in other && other.dateKey === row.dateKey)) return null
  return { row, deletedAt: row.deletedAt as number }
}
