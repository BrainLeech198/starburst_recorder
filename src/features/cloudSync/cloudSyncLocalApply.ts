import { store } from '@/core/db'
import {
  ASSISTANT_SESSIONS_STORAGE_KEY,
  flushAssistantChatWrites,
  importChatSessions,
} from '@/features/assistant/assistantChatStore'
import type { CloudSyncMergePlan } from './cloudSyncMerge'
import { applyCloudPrefs } from '@/features/settings/userPrefs'

type ReadyPlan = Extract<CloudSyncMergePlan, { status: 'ready' }>

/** Apply only received structured rows; the store commits rows, hard deletes and outbox cleanup atomically. */
export async function applyCloudSyncDatabaseChanges(plan: ReadyPlan) {
  const localStorageKeys = new Set(plan.localStorageChanges.map((change) => change.key))
  const databaseKeys = plan.appliedChangeKeys.filter((key) => !localStorageKeys.has(key))
  return store.applyCloudSyncChanges(
    plan.databaseSections,
    plan.databaseDeletes,
    databaseKeys,
  )
}

/** Apply remote preference/chat state without creating a new local outbox branch. */
export async function applyCloudSyncLocalStorageChanges(plan: ReadyPlan) {
  const preferences: Record<string, string | null> = {}
  let assistantSessionsChanged = false
  for (const change of plan.localStorageChanges) {
    if (change.key === ASSISTANT_SESSIONS_STORAGE_KEY) {
      assistantSessionsChanged = true
      continue
    }
    if (change.operation === 'delete') preferences[change.key] = null
    else {
      if (typeof change.record !== 'string') throw new TypeError('Cloud sync preference value is invalid')
      preferences[change.key] = change.record
    }
  }
  const preferenceCount = Object.keys(preferences).length > 0 ? applyCloudPrefs(preferences) : 0
  const assistant = assistantSessionsChanged
    ? importChatSessions(plan.payload.chats ?? [], 'replace', { trackCloudChanges: false })
    : null
  if (assistantSessionsChanged) await flushAssistantChatWrites()
  return { preferenceCount, assistant }
}
