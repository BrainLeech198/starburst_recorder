import { ASSISTANT_SESSIONS_STORAGE_KEY, normalizeChatSessions } from '@/features/assistant/assistantChatStore'
import { ALL_SECTIONS, createBackupDocument, readBackupValue } from '@/features/diary/diaryBackup'
import type { CloudOutboxDelete } from '@/core/db/cloudOutbox'
import type { BackupPayload } from '@/features/diary/diaryBackup'
import type { BackupSections } from '@/core/db/store'
import { PREF_KEYS, readPrefs, splitPrefs } from '@/features/settings/userPrefs'
import type { CloudSyncChangeBatch } from './cloudSyncChangeArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'

export type CloudSyncConflictChoice = 'local' | 'remote'

export interface CloudSyncMergeConflict {
  key: string
  local: CloudSyncPendingChange
  remote: CloudSyncPendingChange
}

export type CloudSyncMergePlan =
  | { status: 'conflicts-required'; conflicts: CloudSyncMergeConflict[] }
  | {
      status: 'ready'
      payload: BackupPayload
      databaseSections: BackupSections
      databaseDeletes: CloudOutboxDelete[]
      localStorageChanges: CloudSyncPendingChange[]
      appliedChangeKeys: string[]
      keptLocalKeys: string[]
      conflicts: CloudSyncMergeConflict[]
    }

const RECORD_TARGETS = {
  diaryEntry: { field: 'entries', id: 'id' },
  diaryDay: { field: 'days', id: 'dateKey' },
  diaryStamp: { field: 'stamps', id: 'id' },
  diaryPreset: { field: 'presets', id: 'id' },
  schedule: { field: 'schedules', id: 'id' },
  healthFood: { field: 'foods', id: 'id' },
  healthMeal: { field: 'meals', id: 'id' },
  healthIntake: { field: 'intakes', id: 'id' },
  healthSleep: { field: 'sleeps', id: 'id' },
  healthTraining: { field: 'trainings', id: 'id' },
  healthMeasurement: { field: 'measurements', id: 'dateKey' },
  financeEntry: { field: 'finance', id: 'id' },
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function newestRemoteChanges(batches: CloudSyncChangeBatch[]) {
  const changes = new Map<string, CloudSyncPendingChange>()
  for (const batch of batches) {
    for (const change of batch.changes) changes.set(change.key, change)
  }
  return [...changes.values()]
}

export function findCloudSyncMergeConflicts(
  batches: CloudSyncChangeBatch[],
  localPending: CloudSyncPendingChange[],
): CloudSyncMergeConflict[] {
  const localByKey = new Map(localPending.map((change) => [change.key, change]))
  return newestRemoteChanges(batches).flatMap((remote) => {
    const local = localByKey.get(remote.key)
    return local ? [{ key: remote.key, local, remote }] : []
  })
}

function recordId(change: CloudSyncPendingChange, field: string) {
  if (!change.record || typeof change.record !== 'object' || Array.isArray(change.record)) return null
  const value = (change.record as Record<string, unknown>)[field]
  return typeof value === 'string' && value.length > 0 ? value : null
}

function applyDatabaseChange(payload: BackupPayload, change: CloudSyncPendingChange) {
  if (change.source !== 'database' || change.entityType === 'localStorage') {
    throw new TypeError('Cloud sync change has an invalid database source')
  }
  if (change.entityType === 'healthProfile') {
    if (change.key !== 'healthProfile:me' || change.entityId !== 'me') {
      throw new TypeError('Cloud sync health profile key is invalid')
    }
    if (change.operation === 'delete') payload.profile = null
    else {
      if (!change.record || typeof change.record !== 'object' || Array.isArray(change.record) ||
          (change.record as Record<string, unknown>).id !== 'me') {
        throw new TypeError('Cloud sync health profile record is invalid')
      }
      payload.profile = change.record as NonNullable<BackupPayload['profile']>
    }
    return
  }

  const target = RECORD_TARGETS[change.entityType as keyof typeof RECORD_TARGETS]
  if (!target || change.key !== `${change.entityType}:${change.entityId}`) {
    throw new TypeError('Cloud sync database entity key is invalid')
  }
  const list = payload[target.field] as unknown as Array<Record<string, unknown>>
  const index = list.findIndex((item) => item[target.id] === change.entityId)
  if (change.operation === 'delete') {
    if (index >= 0) list.splice(index, 1)
    return
  }
  if (recordId(change, target.id) !== change.entityId) {
    throw new TypeError('Cloud sync database record key does not match its change')
  }
  if (index >= 0) list[index] = change.record as Record<string, unknown>
  else list.push(change.record as Record<string, unknown>)
}

function applyLocalStorageChange(payload: BackupPayload, change: CloudSyncPendingChange) {
  if (change.source !== 'localStorage' || change.entityType !== 'localStorage' || change.key !== change.entityId) {
    throw new TypeError('Cloud sync change has an invalid localStorage source')
  }
  if (change.key === ASSISTANT_SESSIONS_STORAGE_KEY) {
    if (change.operation === 'delete') payload.chats = []
    else {
      if (typeof change.record !== 'string') throw new TypeError('Cloud sync assistant sessions are invalid')
      let parsed: unknown
      try { parsed = JSON.parse(change.record) } catch { throw new TypeError('Cloud sync assistant sessions are invalid') }
      if (!isRecord(parsed) || !Array.isArray(parsed.sessions)) {
        throw new TypeError('Cloud sync assistant sessions are invalid')
      }
      const sessions = normalizeChatSessions(parsed.sessions)
      if (parsed.sessions.length > 0 && sessions.length === 0) {
        throw new TypeError('Cloud sync assistant sessions are invalid')
      }
      payload.chats = sessions
    }
    return
  }
  if (!PREF_KEYS.includes(change.key as typeof PREF_KEYS[number])) {
    throw new TypeError('Cloud sync preference key is not allowed')
  }
  const combined = { ...(payload.prefs ?? {}), ...(payload.aiModels ?? {}) }
  if (change.operation === 'delete') delete combined[change.key]
  else {
    if (typeof change.record !== 'string') throw new TypeError('Cloud sync preference value is invalid')
    combined[change.key] = change.record
  }
  const normalized = readPrefs(combined)
  const split = splitPrefs(normalized)
  payload.prefs = split.prefs
  payload.aiModels = split.aiModels
}

/** Plan an incoming revision without writing local data; every same-key local branch needs an explicit choice. */
export function planCloudSyncMerge(
  localPayload: BackupPayload,
  batches: CloudSyncChangeBatch[],
  localPending: CloudSyncPendingChange[],
  choices: Record<string, CloudSyncConflictChoice> = {},
): CloudSyncMergePlan {
  const payload = structuredClone(localPayload)
  const remoteChanges = newestRemoteChanges(batches)
  const conflicts = findCloudSyncMergeConflicts(batches, localPending)
  const unresolved = conflicts.filter(({ key }) => choices[key] !== 'local' && choices[key] !== 'remote')
  if (unresolved.length > 0) return { status: 'conflicts-required', conflicts: unresolved }

  const appliedChangeKeys: string[] = []
  const keptLocalKeys: string[] = []
  const appliedChanges: CloudSyncPendingChange[] = []
  for (const change of remoteChanges) {
    const choice = choices[change.key]
    if (choice === 'local') {
      keptLocalKeys.push(change.key)
      continue
    }
    if (change.source === 'database') applyDatabaseChange(payload, change)
    else applyLocalStorageChange(payload, change)
    appliedChangeKeys.push(change.key)
    appliedChanges.push(change)
  }

  const normalized = readBackupValue(createBackupDocument(payload, ALL_SECTIONS))
  if (!normalized.ok) throw new TypeError('Could not validate the merged cloud sync payload')
  const safePayload = normalized.payload
  const databaseSections: BackupSections = {
    diary: { entries: [], stamps: [], days: [], presets: [] },
    schedule: { items: [] },
    health: { profile: null, foods: [], meals: [], intakes: [], sleeps: [], measurements: [] },
    training: { entries: [] },
    finance: { entries: [] },
  }
  const databaseDeletes: CloudOutboxDelete[] = []
  const localStorageChanges: CloudSyncPendingChange[] = []
  for (const change of appliedChanges) {
    if (change.source === 'localStorage') {
      localStorageChanges.push(change)
      continue
    }
    if (change.operation === 'delete') {
      databaseDeletes.push({ entityType: change.entityType as CloudOutboxDelete['entityType'], entityId: change.entityId })
      continue
    }
    if (change.entityType === 'healthProfile') {
      const profile = safePayload.profile
      if (!profile || profile.id !== 'me') throw new TypeError('Cloud sync health profile failed validation')
      databaseSections.health!.profile = profile
      continue
    }
    const target = RECORD_TARGETS[change.entityType as keyof typeof RECORD_TARGETS]
    const list = safePayload[target.field] as unknown as Array<Record<string, unknown>>
    const record = list.find((item) => item[target.id] === change.entityId)
    if (!record) throw new TypeError('Cloud sync database record failed validation')
    const section = target.field === 'schedules'
      ? 'schedule'
      : target.field === 'trainings'
        ? 'training'
        : target.field === 'finance'
          ? 'finance'
          : ['entries', 'stamps', 'days', 'presets'].includes(target.field)
            ? 'diary'
            : 'health'
    const sectionField = section === 'schedule' ? 'items'
      : section === 'training' || section === 'finance' ? 'entries' : target.field
    const destination = databaseSections[section] as unknown as Record<string, unknown[]>
    destination[sectionField].push(record)
  }
  return {
    status: 'ready', payload: safePayload, databaseSections, databaseDeletes,
    localStorageChanges, appliedChangeKeys, keptLocalKeys, conflicts,
  }
}
