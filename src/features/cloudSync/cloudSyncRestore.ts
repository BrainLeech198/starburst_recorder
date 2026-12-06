import { ALL_SECTIONS } from '@/features/diary/diaryBackup'
import type { BackupPayload } from '@/features/diary/diaryBackup'
import { buildBackupZip, readBackupZipStream } from '@/features/diary/diaryBackupArchive'
import type { BackupArchiveReadResult, BackupZipFile } from '@/features/diary/diaryBackupArchive'
import type { SaveOutcome } from '@/platform/saveFile'
import type { VerifiedSnapshotDownload } from './cloudSyncClient'

export interface CloudSnapshotDownloader {
  downloadSnapshot: (snapshotId: string) => Promise<VerifiedSnapshotDownload>
}

export class CloudRestoreGuardError extends Error {
  constructor(readonly code: 'invalid_cloud_archive' | 'invalid_cloud_data' | 'local_snapshot_canceled' | 'local_snapshot_unconfirmed') {
    super(code)
    this.name = 'CloudRestoreGuardError'
  }
}

export type ValidatedCloudBackup = BackupArchiveReadResult & { ok: true }
type ExternalSnapshotOutcome = Extract<SaveOutcome, { kind: 'downloaded' | 'shared' }>

export interface CloudRestoreOptions<T> {
  /** A translated filename label, such as the existing pre-import snapshot label. */
  snapshotName: string
  /** Read a fresh, complete local payload immediately before applying cloud data. */
  exportLocalData: () => Promise<BackupPayload>
  /** Must resolve only after the platform has accepted the generated ZIP. */
  saveSnapshot: (file: BackupZipFile) => Promise<SaveOutcome>
  /** Browser downloads and iOS shares need explicit user confirmation that a copy was saved. */
  confirmExternalSnapshot?: (outcome: ExternalSnapshotOutcome, filename: string) => Promise<boolean>
  /** This callback may write to the local database and runs only after both validations. */
  applyCloudData: (incoming: ValidatedCloudBackup) => Promise<T>
}

/**
 * Verify a downloaded cloud ZIP, save a full-account local ZIP, then allow any
 * cloud restore callback to mutate local data. A failure at either gate never applies.
 */
export async function restoreCloudSnapshotSafely<T>(
  downloader: CloudSnapshotDownloader,
  snapshotId: string,
  options: CloudRestoreOptions<T>,
) {
  const downloaded = await downloader.downloadSnapshot(snapshotId)
  const archive = await readBackupZipStream(downloaded.body, downloaded.byteLength)
  if (!archive.ok) throw new CloudRestoreGuardError('invalid_cloud_archive')
  const incoming: ValidatedCloudBackup = { ...archive, ok: true }

  const localPayload = await options.exportLocalData()
  const snapshot = buildBackupZip(localPayload, options.snapshotName, ALL_SECTIONS)
  const outcome = await options.saveSnapshot(snapshot)
  if (outcome.kind === 'canceled') throw new CloudRestoreGuardError('local_snapshot_canceled')
  if (
    outcome.kind !== 'saved' &&
    !(await options.confirmExternalSnapshot?.(outcome, snapshot.filename))
  ) {
    throw new CloudRestoreGuardError('local_snapshot_unconfirmed')
  }

  const result = await options.applyCloudData(incoming)
  return {
    snapshotFilename: snapshot.filename,
    snapshotOutcome: outcome,
    sourceEpoch: downloaded.sourceEpoch,
    revision: downloaded.revision,
    result,
  }
}
