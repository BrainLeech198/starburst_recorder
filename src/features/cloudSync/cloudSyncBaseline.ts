import { ASSISTANT_SESSIONS_STORAGE_KEY } from '@/features/assistant/assistantChatStore'
import { readBackupZipStream } from '@/features/diary/diaryBackupArchive'
import type { BackupPayload } from '@/features/diary/diaryBackup'
import { PREF_KEYS } from '@/features/settings/userPrefs'
import type { VerifiedSnapshotDownload } from './cloudSyncClient'
import type { CloudSyncChangeBatch } from './cloudSyncChangeArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'

const DATABASE_COLLECTIONS = [
  ['diaryEntry', 'entries', 'id'],
  ['diaryDay', 'days', 'dateKey'],
  ['diaryStamp', 'stamps', 'id'],
  ['diaryPreset', 'presets', 'id'],
  ['schedule', 'schedules', 'id'],
  ['healthFood', 'foods', 'id'],
  ['healthMeal', 'meals', 'id'],
  ['healthIntake', 'intakes', 'id'],
  ['healthSleep', 'sleeps', 'id'],
  ['healthTraining', 'trainings', 'id'],
  ['healthMeasurement', 'measurements', 'dateKey'],
  ['financeEntry', 'finance', 'id'],
] as const

function makeChange(
  snapshotId: string,
  changedAt: number,
  source: CloudSyncPendingChange['source'],
  entityType: CloudSyncPendingChange['entityType'],
  entityId: string,
  record: unknown,
): CloudSyncPendingChange {
  const key = source === 'database' ? `${entityType}:${entityId}` : entityId
  return {
    source,
    key,
    entityType,
    entityId,
    changeId: `baseline-${snapshotId}-${key}`,
    changedAt,
    operation: 'upsert',
    record,
  }
}

function payloadChanges(payload: BackupPayload, snapshotId: string, changedAt: number) {
  const changes: CloudSyncPendingChange[] = []
  for (const [entityType, field, idField] of DATABASE_COLLECTIONS) {
    const records = payload[field] as unknown as Array<Record<string, unknown>> | undefined
    for (const record of records ?? []) {
      const entityId = record[idField]
      if (typeof entityId !== 'string' || !entityId) throw new TypeError('Cloud baseline contains a record without an ID')
      changes.push(makeChange(snapshotId, changedAt, 'database', entityType, entityId, record))
    }
  }
  if (payload.profile) changes.push(makeChange(snapshotId, changedAt, 'database', 'healthProfile', 'me', payload.profile))
  for (const key of PREF_KEYS) {
    const value = payload.prefs?.[key] ?? payload.aiModels?.[key]
    if (typeof value === 'string') changes.push(makeChange(snapshotId, changedAt, 'localStorage', 'localStorage', key, value))
  }
  if (payload.chats?.length) {
    changes.push(makeChange(
      snapshotId,
      changedAt,
      'localStorage',
      'localStorage',
      ASSISTANT_SESSIONS_STORAGE_KEY,
      JSON.stringify({ sessions: payload.chats }),
    ))
  }
  return changes
}

/** Verify a downloaded full backup and expose its rows as stable synthetic upserts for merge planning. */
export async function readCloudSnapshotBaseline(
  downloaded: VerifiedSnapshotDownload,
): Promise<CloudSyncChangeBatch> {
  const archive = await readBackupZipStream(downloaded.body, downloaded.byteLength)
  if (!archive.ok) throw new TypeError('Cloud baseline ZIP failed integrity or backup validation')
  return {
    format: 'starburst-cloud-sync-change-batch',
    version: 1,
    sourceEpoch: downloaded.sourceEpoch,
    baseRevision: downloaded.revision,
    changes: payloadChanges(archive.payload, downloaded.snapshotId, downloaded.revision),
  }
}
