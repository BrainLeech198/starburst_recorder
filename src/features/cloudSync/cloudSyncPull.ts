import type {
  CloudChangeBatchIndex,
  CloudDeviceState,
  CloudChangeBatchPage,
  VerifiedSnapshotDownload,
} from './cloudSyncClient'
import { readBackupZipStream } from '@/features/diary/diaryBackupArchive'
import { readCloudSyncChangeBatch } from './cloudSyncChangeArchive'
import type { CloudSyncChangeBatch } from './cloudSyncChangeArchive'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'

export interface CloudSyncPullClient {
  getDevices(): Promise<CloudDeviceState>
  listChangeBatches(afterRevision: number): Promise<CloudChangeBatchPage>
  downloadChangeBatch(uploadId: string): Promise<VerifiedSnapshotDownload>
  /** Full snapshots provide the initial baseline to devices that have never synced. */
  listSnapshots?(): Promise<Array<{ snapshotId: string; sourceEpoch: number; revision: number; completedAt: number }>>
  downloadSnapshot?(snapshotId: string): Promise<VerifiedSnapshotDownload>
}

export interface CloudSyncPullCursor {
  sourceEpoch: number
  revision: number
}

export interface DownloadedCloudChangeBatch {
  index: CloudChangeBatchIndex
  archive: CloudSyncChangeBatch
}

export type CloudSyncPullResult =
  | { status: 'idle'; revision: number }
  | { status: 'branch-required'; reason: 'source-epoch' | 'remote-revision-behind'; local: CloudSyncPullCursor; remote: CloudDeviceState }
  | {
      status: 'downloaded'
      sourceEpoch: number
      remoteRevision: number
      nextRevision: number
      hasMore: boolean
      batches: DownloadedCloudChangeBatch[]
      conflicts: Array<{ key: string; local: CloudSyncPendingChange; remote: CloudSyncPendingChange }>
    }

const DEFAULT_MAX_BATCHES = 20

function findPendingConflicts(
  batches: DownloadedCloudChangeBatch[],
  localPending: CloudSyncPendingChange[],
) {
  const pendingByKey = new Map(localPending.map((change) => [change.key, change]))
  const conflicts = new Map<string, { key: string; local: CloudSyncPendingChange; remote: CloudSyncPendingChange }>()
  for (const batch of batches) {
    for (const remote of batch.archive.changes) {
      const local = pendingByKey.get(remote.key)
      if (local) conflicts.set(remote.key, { key: remote.key, local, remote })
    }
  }
  return [...conflicts.values()]
}

/** Download a bounded, contiguous set of revision batches and verify each ZIP before returning it. */
export async function downloadCloudSyncChanges(
  client: CloudSyncPullClient,
  cursor: CloudSyncPullCursor,
  localPending: CloudSyncPendingChange[],
  maxBatches = DEFAULT_MAX_BATCHES,
): Promise<CloudSyncPullResult> {
  if (!Number.isSafeInteger(cursor.sourceEpoch) || cursor.sourceEpoch < 1 ||
      !Number.isSafeInteger(cursor.revision) || cursor.revision < 0 ||
      !Number.isSafeInteger(maxBatches) || maxBatches < 1 || maxBatches > 100) {
    throw new TypeError('Invalid cloud sync pull cursor or limit')
  }

  const remote = await client.getDevices()
  if (remote.sourceEpoch !== cursor.sourceEpoch) {
    return { status: 'branch-required', reason: 'source-epoch', local: cursor, remote }
  }
  if (remote.revision < cursor.revision) {
    return { status: 'branch-required', reason: 'remote-revision-behind', local: cursor, remote }
  }
  if (remote.revision === cursor.revision) return { status: 'idle', revision: remote.revision }

  const batches: DownloadedCloudChangeBatch[] = []
  let afterRevision = cursor.revision
  while (afterRevision < remote.revision && batches.length < maxBatches) {
    const page = await client.listChangeBatches(afterRevision)
    if (page.sourceEpoch !== cursor.sourceEpoch || page.revision !== remote.revision || page.afterRevision !== afterRevision) {
      throw new TypeError('Cloud sync batch page changed while downloading')
    }
    if (page.batches.length === 0) throw new TypeError('Cloud sync batch chain is incomplete')

    for (const index of page.batches) {
      if (batches.length >= maxBatches) break
      if (
        index.baseRevision !== afterRevision || index.revision !== afterRevision + 1 ||
        index.sourceEpoch !== cursor.sourceEpoch
      ) throw new TypeError('Cloud sync batch chain is not contiguous')

      const downloaded = await client.downloadChangeBatch(index.uploadId)
      const parsed = await readBackupZipStream(downloaded.body, downloaded.byteLength)
      // Change ZIPs intentionally have no normal backup sections, so readBackupZipStream
      // reports the backup payload as invalid while retaining verified ZIP metadata.
      let archive: CloudSyncChangeBatch
      try {
        archive = readCloudSyncChangeBatch(parsed)
      } catch {
        throw new TypeError('Cloud sync change archive failed ZIP or envelope validation')
      }
      if (
        archive.sourceEpoch !== index.sourceEpoch || archive.baseRevision !== index.baseRevision ||
        (archive.targetRevision !== undefined && archive.targetRevision !== index.revision)
      ) {
        throw new TypeError('Cloud sync change archive does not match its index')
      }
      batches.push({ index, archive })
      afterRevision = index.revision
    }
  }

  return {
    status: 'downloaded',
    sourceEpoch: cursor.sourceEpoch,
    remoteRevision: remote.revision,
    nextRevision: afterRevision,
    hasMore: afterRevision < remote.revision,
    batches,
    conflicts: findPendingConflicts(batches, localPending),
  }
}
