import { acknowledgeLocalCloudChange, pendingLocalCloudChanges } from '@/core/db/localCloudOutbox'
import type { CloudOutboxEntityType, CloudOutboxOperation } from '@/core/db/cloudOutbox'
import {
  ASSISTANT_SESSIONS_STORAGE_KEY,
  assistantChatSyncSnapshot,
} from '@/features/assistant/assistantChatStore'
import { PREF_KEYS } from '@/features/settings/userPrefs'
import type { PendingCloudChange } from '@/core/db/cloudOutbox'

export interface CloudSyncOutboxDependencies {
  pendingDatabase: (limit: number) => Promise<PendingCloudChange[]>
  acknowledgeDatabase: (key: string, changeId: string) => Promise<boolean>
}

export interface CloudSyncPendingChange {
  source: 'database' | 'localStorage'
  key: string
  entityType: CloudOutboxEntityType | 'localStorage'
  entityId: string
  changeId: string
  changedAt: number
  operation: CloudOutboxOperation
  record: unknown | null
}

/** Read both durable local queues and return the oldest pending snapshots first. */
export async function readCloudSyncPendingChanges(
  limit = 100,
  dependencies?: Pick<CloudSyncOutboxDependencies, 'pendingDatabase'>,
): Promise<CloudSyncPendingChange[]> {
  const safeLimit = Number.isSafeInteger(limit) ? Math.max(0, Math.min(limit, 1000)) : 100
  if (safeLimit === 0) return []

  const pendingDatabase = dependencies?.pendingDatabase ?? (await import('@/features/diary/diaryRepo')).pendingCloudChanges
  const [database, preferenceChanges, assistantMarkers] = await Promise.all([
    pendingDatabase(safeLimit),
    Promise.resolve(pendingLocalCloudChanges(PREF_KEYS)),
    Promise.resolve(pendingLocalCloudChanges([ASSISTANT_SESSIONS_STORAGE_KEY])),
  ])
  const assistantSnapshot = assistantMarkers.some(({ marker }) => marker.operation === 'upsert')
    ? await assistantChatSyncSnapshot()
    : null
  const localStorageChanges = [
    ...preferenceChanges,
    ...assistantMarkers.map(({ marker }) => ({
      marker,
      value: marker.operation === 'delete' ? null : assistantSnapshot,
    })),
  ]

  const combined: CloudSyncPendingChange[] = [
    ...database.map(({ marker, record }) => ({
      source: 'database' as const,
      key: marker.key,
      entityType: marker.entityType,
      entityId: marker.entityId,
      changeId: marker.changeId,
      changedAt: marker.changedAt,
      operation: marker.operation,
      record,
    })),
    ...localStorageChanges.map(({ marker, value }) => ({
      source: 'localStorage' as const,
      key: marker.key,
      entityType: 'localStorage' as const,
      entityId: marker.key,
      changeId: marker.changeId,
      changedAt: marker.changedAt,
      operation: marker.operation,
      record: value,
    })),
  ]

  return combined.sort((left, right) => left.changedAt - right.changedAt).slice(0, safeLimit)
}

/** A stale acknowledgement must never clear a newer edit in either local store. */
export async function acknowledgeCloudSyncChange(
  change: CloudSyncPendingChange,
  dependencies?: Pick<CloudSyncOutboxDependencies, 'acknowledgeDatabase'>,
): Promise<boolean> {
  if (change.source === 'localStorage') {
    return acknowledgeLocalCloudChange({ key: change.key, changeId: change.changeId })
  }
  const acknowledgeDatabase = dependencies?.acknowledgeDatabase ??
    (await import('@/features/diary/diaryRepo')).acknowledgeCloudChange
  return acknowledgeDatabase(change.key, change.changeId)
}
