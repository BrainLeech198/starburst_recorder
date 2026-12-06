import { newId } from '@/core/utils/id'
import type { DiaryEntry } from './schema'

export type CloudOutboxEntityType =
  | 'diaryEntry'
  | 'diaryDay'
  | 'diaryStamp'
  | 'diaryPreset'
  | 'healthProfile'
  | 'healthFood'
  | 'healthIntake'
  | 'healthMeal'
  | 'healthSleep'
  | 'healthTraining'
  | 'healthMeasurement'
  | 'financeEntry'
  | 'schedule'
export type CloudOutboxOperation = 'upsert' | 'delete'

/** A remotely confirmed hard delete to apply in the local database transaction. */
export interface CloudOutboxDelete {
  entityType: CloudOutboxEntityType
  entityId: string
}

export interface CloudOutboxMarker {
  /** Stable row key: one pending marker per entity, so repeated edits coalesce. */
  key: string
  entityType: CloudOutboxEntityType
  entityId: string
  changeId: string
  changedAt: number
  operation: CloudOutboxOperation
}

export interface PendingCloudChange {
  marker: CloudOutboxMarker
  record: unknown | null
}

export interface PendingCloudEntryChange extends PendingCloudChange {
  record: DiaryEntry | null
}

export function createCloudOutboxMarker(
  entityType: CloudOutboxEntityType,
  entityId: string,
  changedAt: number,
  operation: CloudOutboxOperation = 'upsert',
): CloudOutboxMarker {
  return {
    key: `${entityType}:${entityId}`,
    entityType,
    entityId,
    changeId: newId(),
    changedAt,
    operation,
  }
}
