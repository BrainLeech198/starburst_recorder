import { readBackupZipStream } from '@/features/diary/diaryBackupArchive'
import type { CloudSyncChangeBatch } from './cloudSyncChangeArchive'
import { readCloudSyncChangeBatch } from './cloudSyncChangeArchive'
import type {
  CloudRecoveryPointBatchPage,
  CloudRecoveryPointManifest,
  VerifiedSnapshotDownload,
} from './cloudSyncClient'
import { planCloudSyncMerge } from './cloudSyncMerge'
import type { CloudSnapshotDownloader, CloudRestoreOptions, ValidatedCloudBackup } from './cloudSyncRestore'
import { cloudSnapshotMatchesServer, CloudRestoreGuardError, restorePreparedCloudBackupSafely } from './cloudSyncRestore'

export interface CloudRecoveryPointClient extends CloudSnapshotDownloader {
  getRecoveryPointManifest: (recoveryPointId: string) => Promise<CloudRecoveryPointManifest>
  listRecoveryPointBatches: (recoveryPointId: string, afterRevision: number) => Promise<CloudRecoveryPointBatchPage>
  downloadChangeBatch: (uploadId: string) => Promise<VerifiedSnapshotDownload>
}

function invalidArchive(): never {
  throw new CloudRestoreGuardError('invalid_cloud_archive')
}

function validateBaselineManifest(
  point: CloudRecoveryPointManifest,
  downloaded: VerifiedSnapshotDownload,
) {
  const baseline = point.baseline
  if (
    downloaded.snapshotId !== baseline.snapshotId ||
    downloaded.sourceEpoch !== point.sourceEpoch || downloaded.revision !== point.baseRevision ||
    downloaded.sourceEpoch !== baseline.sourceEpoch || downloaded.revision !== baseline.revision ||
    downloaded.byteLength !== baseline.byteLength || downloaded.manifestSha256 !== baseline.manifestSha256
  ) invalidArchive()
}

function validateBatchPage(
  point: CloudRecoveryPointManifest,
  page: CloudRecoveryPointBatchPage,
  recoveryPointId: string,
  afterRevision: number,
) {
  if (
    page.recoveryPointId !== recoveryPointId || page.sourceEpoch !== point.sourceEpoch ||
    page.baseRevision !== point.baseRevision || page.revision !== point.revision ||
    page.afterRevision !== afterRevision || page.batches.length === 0
  ) invalidArchive()
}

/** Download and validate a full baseline plus every indexed delta before any local write. */
export async function restoreCloudRecoveryPointSafely<T>(
  client: CloudRecoveryPointClient,
  recoveryPointId: string,
  options: CloudRestoreOptions<T>,
) {
  const point = await client.getRecoveryPointManifest(recoveryPointId)
  if (
    point.recoveryPointId !== recoveryPointId || point.baseRevision > point.revision ||
    point.baseline.sourceEpoch !== point.sourceEpoch || point.baseline.revision !== point.baseRevision
  ) invalidArchive()

  const downloadedBaseline = await client.downloadSnapshot(point.baseline.snapshotId)
  validateBaselineManifest(point, downloadedBaseline)
  const baselineArchive = await readBackupZipStream(downloadedBaseline.body, downloadedBaseline.byteLength)
  if (!baselineArchive.ok || baselineArchive.skipped > 0) invalidArchive()
  if (
    baselineArchive.archiveMetadata !== undefined &&
    !cloudSnapshotMatchesServer(baselineArchive.archiveMetadata, point.sourceEpoch, point.baseRevision)
  ) invalidArchive()
  // Keep the normalized payload only; the parser's raw JSON tree can be large on mobile.
  delete baselineArchive.backupRaw

  const latestChanges = new Map<string, { change: CloudSyncChangeBatch['changes'][number]; order: number }>()
  let changeOrder = 0
  let cursor = point.baseRevision
  while (cursor < point.revision) {
    const page = await client.listRecoveryPointBatches(recoveryPointId, cursor)
    validateBatchPage(point, page, recoveryPointId, cursor)
    for (const index of page.batches) {
      if (
        index.sourceEpoch !== point.sourceEpoch || index.baseRevision !== cursor ||
        index.revision !== cursor + 1 || !index.uploadId
      ) invalidArchive()
      const downloaded = await client.downloadChangeBatch(index.uploadId)
      if (
        downloaded.snapshotId !== index.uploadId || downloaded.sourceEpoch !== point.sourceEpoch ||
        downloaded.revision !== index.revision
      ) invalidArchive()
      const archive = await readBackupZipStream(downloaded.body, downloaded.byteLength)
      // Delta ZIPs intentionally have no ordinary backup sections and are marked `ok: false` by the
      // regular backup reader. Their manifest/CRC and cloudSync envelope are still validated below.
      let batch: CloudSyncChangeBatch
      try {
        batch = readCloudSyncChangeBatch(archive)
      } catch {
        invalidArchive()
      }
      if (
        batch.sourceEpoch !== point.sourceEpoch || batch.baseRevision !== index.baseRevision ||
        (batch.targetRevision !== undefined && batch.targetRevision !== index.revision)
      ) invalidArchive()
      delete archive.backupRaw
      for (const change of batch.changes) {
        latestChanges.set(change.key, { change, order: changeOrder++ })
      }
      cursor = index.revision
    }
    if (
      page.nextRevision !== cursor || page.hasMore !== (cursor < point.revision) ||
      (page.hasMore && cursor <= page.afterRevision)
    ) invalidArchive()
  }
  if (cursor !== point.revision) invalidArchive()

  let merged: ReturnType<typeof planCloudSyncMerge>
  try {
    merged = planCloudSyncMerge(
      baselineArchive.payload,
      latestChanges.size === 0 ? [] : [{
        format: 'starburst-cloud-sync-change-batch',
        version: 1,
        sourceEpoch: point.sourceEpoch,
        baseRevision: point.baseRevision,
        changes: [...latestChanges.values()].sort((left, right) => left.order - right.order).map(({ change }) => change),
      }],
      [],
    )
  } catch {
    throw new CloudRestoreGuardError('invalid_cloud_data')
  }
  if (merged.status !== 'ready') throw new CloudRestoreGuardError('invalid_cloud_data')
  const incoming: ValidatedCloudBackup = { ...baselineArchive, ok: true, payload: merged.payload }
  return restorePreparedCloudBackupSafely(incoming, {
    sourceEpoch: point.sourceEpoch,
    revision: point.revision,
  }, options)
}
