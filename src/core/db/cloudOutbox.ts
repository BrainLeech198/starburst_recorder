import { newId } from '@/core/utils/id'
import type { DiaryEntry } from './schema'

export type CloudOutboxEntityType = 'diaryEntry'

export interface CloudOutboxMarker {
  /** Stable row key: one pending marker per entity, so repeated edits coalesce. */
  key: string
  entityType: CloudOutboxEntityType
  entityId: string
  changeId: string
  changedAt: number
}

export interface PendingCloudEntryChange {
  marker: CloudOutboxMarker
  record: DiaryEntry
}

export function createCloudOutboxMarker(
  entityType: CloudOutboxEntityType,
  entityId: string,
  changedAt: number,
): CloudOutboxMarker {
  return {
    key: `${entityType}:${entityId}`,
    entityType,
    entityId,
    changeId: newId(),
    changedAt,
  }
}
