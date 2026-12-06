import { ALL_SECTIONS } from '@/features/diary/diaryBackup'
import { buildBackupZip } from '@/features/diary/diaryBackupArchive'
import type { BackupZipFile } from '@/features/diary/diaryBackupArchive'
import type { BackupPayload } from '@/features/diary/diaryBackup'
import type { SaveOutcome } from '@/platform/saveFile'
import type { CloudSyncMergePlan } from './cloudSyncMerge'

type ExternalSnapshotOutcome = Extract<SaveOutcome, { kind: 'downloaded' | 'shared' }>

export class CloudSyncApplyGuardError extends Error {
  constructor(readonly code: 'unresolved_conflicts' | 'snapshot_canceled' | 'snapshot_unconfirmed' | 'local_state_changed') {
    super(code)
    this.name = 'CloudSyncApplyGuardError'
  }
}

export class CloudSyncPartialApplyError extends Error {
  constructor(readonly snapshotFilename: string, readonly stage: 'local-storage') {
    super(stage)
    this.name = 'CloudSyncPartialApplyError'
  }
}

export interface CloudSyncApplyDependencies {
  snapshotName: string
  exportLocalData: () => Promise<BackupPayload>
  saveSnapshot: (file: BackupZipFile) => Promise<SaveOutcome>
  confirmExternalSnapshot?: (outcome: ExternalSnapshotOutcome, filename: string) => Promise<boolean>
  /** Recheck conflict-sensitive local state after any save confirmation and before the first write. */
  validateBeforeApply?: () => Promise<boolean>
  applyDatabase: (plan: Extract<CloudSyncMergePlan, { status: 'ready' }>) => Promise<unknown>
  applyLocalStorage: (plan: Extract<CloudSyncMergePlan, { status: 'ready' }>) => Promise<unknown>
}

/** Save a complete external pre-sync ZIP and require confirmation before mutating local data. */
export async function applyCloudSyncMergeSafely(
  plan: CloudSyncMergePlan,
  dependencies: CloudSyncApplyDependencies,
) {
  if (plan.status !== 'ready') throw new CloudSyncApplyGuardError('unresolved_conflicts')
  const localPayload = await dependencies.exportLocalData()
  const snapshot = buildBackupZip(localPayload, dependencies.snapshotName, ALL_SECTIONS)
  const outcome = await dependencies.saveSnapshot(snapshot)
  if (outcome.kind === 'canceled') throw new CloudSyncApplyGuardError('snapshot_canceled')
  if (
    outcome.kind !== 'saved' &&
    !(await dependencies.confirmExternalSnapshot?.(outcome, snapshot.filename))
  ) throw new CloudSyncApplyGuardError('snapshot_unconfirmed')

  if (dependencies.validateBeforeApply && !(await dependencies.validateBeforeApply())) {
    throw new CloudSyncApplyGuardError('local_state_changed')
  }

  const database = await dependencies.applyDatabase(plan)
  let localStorage: unknown
  try {
    localStorage = await dependencies.applyLocalStorage(plan)
  } catch {
    throw new CloudSyncPartialApplyError(snapshot.filename, 'local-storage')
  }
  return { snapshotFilename: snapshot.filename, snapshotOutcome: outcome, database, localStorage }
}
