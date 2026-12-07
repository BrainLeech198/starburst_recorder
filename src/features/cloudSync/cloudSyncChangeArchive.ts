import { emptyPayload } from '@/features/diary/diaryBackup'
import { buildBackupZip } from '@/features/diary/diaryBackupArchive'
import type { BackupArchiveReadResult, BackupZipFile } from '@/features/diary/diaryBackupArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'

const ARCHIVE_KIND = 'starburst-cloud-sync-change-batch'
const ARCHIVE_VERSION = 1
const MAX_CHANGES_PER_BATCH = 1000

export interface CloudSyncChangeBatch {
  format: typeof ARCHIVE_KIND
  version: typeof ARCHIVE_VERSION
  sourceEpoch: number
  baseRevision: number
  /** Explicit server-order marker in new ZIPs; missing only in legacy v1 ZIPs. */
  targetRevision?: number
  /** UTC Unix milliseconds; informational only, never the ordering authority. */
  capturedAt?: number
  changes: CloudSyncPendingChange[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validateChange(value: unknown): value is CloudSyncPendingChange {
  if (!isRecord(value)) return false
  return (
    (value.source === 'database' || value.source === 'localStorage') &&
    typeof value.key === 'string' && value.key.length > 0 && value.key.length <= 512 &&
    typeof value.entityType === 'string' && value.entityType.length > 0 && value.entityType.length <= 80 &&
    typeof value.entityId === 'string' && value.entityId.length > 0 && value.entityId.length <= 256 &&
    typeof value.changeId === 'string' && value.changeId.length > 0 && value.changeId.length <= 128 &&
    Number.isSafeInteger(value.changedAt) && (value.changedAt as number) >= 0 &&
    (value.operation === 'upsert' || value.operation === 'delete') &&
    (value.record === null || typeof value.record === 'string' || isRecord(value.record))
  )
}

/**
 * Encode pending local changes in the existing verified ZIP container. Image dataURLs are
 * externalized by the backup writer into ZIP media files, so a change batch never turns them
 * into large JSON strings sent to an ordinary API endpoint.
 */
export function createCloudSyncChangeArchiveMetadata(
  changes: readonly CloudSyncPendingChange[],
  sourceEpoch: number,
  baseRevision: number,
  archiveTime = new Date(),
  includeOrderMarker = true,
): CloudSyncChangeBatch {
  const capturedAt = archiveTime.getTime()
  if (
    !Number.isSafeInteger(sourceEpoch) || sourceEpoch < 1 ||
    !Number.isSafeInteger(baseRevision) || baseRevision < 0 ||
    baseRevision >= Number.MAX_SAFE_INTEGER ||
    !Number.isSafeInteger(capturedAt) || capturedAt < 0 ||
    changes.length < 1 || changes.length > MAX_CHANGES_PER_BATCH ||
    !changes.every(validateChange)
  ) {
    throw new TypeError('Invalid cloud sync change batch')
  }

  const ordered = [...changes].sort((left, right) => left.changedAt - right.changedAt || left.key.localeCompare(right.key))
  if (new Set(ordered.map((change) => change.key)).size !== ordered.length) {
    throw new TypeError('Cloud sync batch contains duplicate entity keys')
  }
  return {
    format: ARCHIVE_KIND,
    version: ARCHIVE_VERSION,
    sourceEpoch,
    baseRevision,
    ...(includeOrderMarker ? { targetRevision: baseRevision + 1, capturedAt } : {}),
    changes: ordered,
  }
}

export function createCloudSyncChangeArchive(
  changes: readonly CloudSyncPendingChange[],
  sourceEpoch: number,
  baseRevision: number,
  archiveTime = new Date(),
  includeOrderMarker = true,
): BackupZipFile {
  const metadata = createCloudSyncChangeArchiveMetadata(changes, sourceEpoch, baseRevision, archiveTime, includeOrderMarker)
  return buildBackupZip(emptyPayload(), '云同步增量', [], archiveTime, metadata as unknown as Record<string, unknown>)
}

/** Validate both the ordinary ZIP integrity result and this archive's change envelope. */
export function readCloudSyncChangeBatch(archive: BackupArchiveReadResult): CloudSyncChangeBatch {
  const value = archive.archiveMetadata
  if (
    !isRecord(value) ||
    value.format !== ARCHIVE_KIND || value.version !== ARCHIVE_VERSION ||
    !Number.isSafeInteger(value.sourceEpoch) || (value.sourceEpoch as number) < 1 ||
    !Number.isSafeInteger(value.baseRevision) || (value.baseRevision as number) < 0 ||
    ((value.targetRevision !== undefined || value.capturedAt !== undefined) &&
      (!Number.isSafeInteger(value.targetRevision) || value.targetRevision !== (value.baseRevision as number) + 1 ||
        !Number.isSafeInteger(value.capturedAt) || (value.capturedAt as number) < 0)) ||
    !Array.isArray(value.changes) || value.changes.length < 1 ||
    value.changes.length > MAX_CHANGES_PER_BATCH ||
    !value.changes.every(validateChange)
  ) {
    throw new TypeError('Invalid cloud sync change archive')
  }
  const changes = value.changes as CloudSyncPendingChange[]
  if (new Set(changes.map((change) => change.key)).size !== changes.length) {
    throw new TypeError('Cloud sync archive contains duplicate entity keys')
  }
  return {
    format: ARCHIVE_KIND,
    version: ARCHIVE_VERSION,
    sourceEpoch: value.sourceEpoch as number,
    baseRevision: value.baseRevision as number,
    ...(value.targetRevision === undefined ? {} : { targetRevision: value.targetRevision as number }),
    ...(value.capturedAt === undefined ? {} : { capturedAt: value.capturedAt as number }),
    changes,
  }
}
