import { newId } from '@/core/utils/id'

const MARKER_PREFIX = 'sb_cloud_outbox_local_v1:'

export interface LocalCloudOutboxMarker {
  key: string
  changeId: string
  changedAt: number
  operation: 'upsert' | 'delete'
}

export interface PendingLocalCloudChange {
  marker: LocalCloudOutboxMarker
  value: string | null
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Mark first: interruption may leave a harmless marker, but cannot leave an unmarked new value. */
export function markLocalCloudChange(
  key: string,
  operation: 'upsert' | 'delete' = 'upsert',
  storage = getStorage(),
): LocalCloudOutboxMarker | null {
  if (!storage) return null
  const marker: LocalCloudOutboxMarker = {
    key,
    changeId: newId(),
    changedAt: Date.now(),
    operation,
  }
  storage.setItem(`${MARKER_PREFIX}${encodeURIComponent(key)}`, JSON.stringify(marker))
  return marker
}

export function pendingLocalCloudChanges(
  allowedKeys: readonly string[],
  storage = getStorage(),
): PendingLocalCloudChange[] {
  if (!storage) return []
  const allowed = new Set(allowedKeys)
  const pending: PendingLocalCloudChange[] = []
  for (let index = 0; index < storage.length; index++) {
    const storageKey = storage.key(index)
    if (!storageKey?.startsWith(MARKER_PREFIX)) continue
    try {
      const marker = JSON.parse(storage.getItem(storageKey) ?? '') as LocalCloudOutboxMarker
      if (!allowed.has(marker.key) || typeof marker.changeId !== 'string') continue
      pending.push({ marker, value: storage.getItem(marker.key) })
    } catch {
      // Ignore a malformed marker; it cannot be safely uploaded or acknowledged.
    }
  }
  return pending
}

export function acknowledgeLocalCloudChange(
  marker: Pick<LocalCloudOutboxMarker, 'key' | 'changeId'>,
  storage = getStorage(),
): boolean {
  if (!storage) return false
  const storageKey = `${MARKER_PREFIX}${encodeURIComponent(marker.key)}`
  try {
    const current = JSON.parse(storage.getItem(storageKey) ?? '') as LocalCloudOutboxMarker
    if (current.changeId !== marker.changeId) return false
    storage.removeItem(storageKey)
    return true
  } catch {
    return false
  }
}

/** Clear an inbound remote change marker before it can be echoed back as a local edit. */
export function clearLocalCloudChange(key: string, storage = getStorage()): void {
  if (!storage) return
  storage.removeItem(`${MARKER_PREFIX}${encodeURIComponent(key)}`)
}
