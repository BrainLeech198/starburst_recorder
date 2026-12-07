import type { CloudDeviceState, UploadState } from './cloudSyncClient'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'
import { acknowledgeCloudSyncChange, readCloudSyncPendingChanges } from './cloudSyncOutbox'
import { createCloudSyncChangeArchive, createCloudSyncChangeArchiveMetadata } from './cloudSyncChangeArchive'
import {
  CloudSnapshotUploadError,
  resumeCloudSnapshotUpload,
  uploadCloudSnapshot,
} from './cloudSnapshotUpload'
import type { CloudSnapshotUploadCheckpoint, CloudSnapshotUploadTransport } from './cloudSnapshotUpload'

const PUSH_BATCH_SIZE = 50
const PENDING_READ_LIMIT = 500

export interface CloudSyncCursor {
  accountId: string
  deviceId: string
  sourceEpoch: number
  revision: number
  lastSyncedAt: number
}

export interface CloudSyncPushClient extends CloudSnapshotUploadTransport {
  getDevices(): Promise<CloudDeviceState>
  getUpload(uploadId: string): Promise<UploadState>
}

export interface CloudSyncPushStateStore {
  getCloudSyncState(key: string): Promise<string | null>
  setCloudSyncState(key: string, value: string): Promise<void>
}

export interface CloudSyncPushCheckpointStore {
  load(): Promise<CloudSnapshotUploadCheckpoint | null>
  save(checkpoint: CloudSnapshotUploadCheckpoint): Promise<void>
  clear(): Promise<void>
}

export interface CloudSyncPushDependencies {
  client: CloudSyncPushClient
  owner: { accountId: string; deviceId: string }
  state: CloudSyncPushStateStore
  checkpoints: CloudSyncPushCheckpointStore
  pendingChanges?: (limit: number) => Promise<CloudSyncPendingChange[]>
  acknowledgeChange?: (change: CloudSyncPendingChange) => Promise<boolean>
  now?: () => number
}

export type CloudSyncPushResult =
  | { status: 'not-primary' }
  | { status: 'baseline-required' }
  | { status: 'branch-required'; cursor: CloudSyncCursor | null; remote: CloudDeviceState }
  | { status: 'idle'; revision: number }
  | { status: 'uploaded'; revision: number; acknowledged: number; morePending: boolean }

function cursorKey(owner: { accountId: string; deviceId: string }) {
  return `cloud-sync-cursor-v1:${encodeURIComponent(owner.accountId)}:${encodeURIComponent(owner.deviceId)}`
}

export function readCloudSyncCursor(raw: string | null): CloudSyncCursor | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Record<string, unknown>
    if (
      typeof value.accountId !== 'string' || value.accountId.length === 0 ||
      typeof value.deviceId !== 'string' || value.deviceId.length === 0 ||
      !Number.isSafeInteger(value.sourceEpoch) || Number(value.sourceEpoch) < 1 ||
      !Number.isSafeInteger(value.revision) || Number(value.revision) < 0 ||
      !Number.isSafeInteger(value.lastSyncedAt) || Number(value.lastSyncedAt) < 0
    ) return null
    return value as unknown as CloudSyncCursor
  } catch {
    return null
  }
}

export async function saveCloudSyncCursor(
  state: CloudSyncPushStateStore,
  owner: CloudSyncCursor,
) {
  await state.setCloudSyncState(cursorKey(owner), JSON.stringify(owner))
}

export async function loadCloudSyncCursor(state: CloudSyncPushStateStore, owner: { accountId: string; deviceId: string }) {
  return readCloudSyncCursor(await state.getCloudSyncState(cursorKey(owner)))
}

function archiveFactory(
  changes: CloudSyncPendingChange[],
  sourceEpoch: number,
  baseRevision: number,
  archiveTime: number,
  includeOrderMarker = true,
) {
  const date = new Date(archiveTime)
  createCloudSyncChangeArchiveMetadata(changes, sourceEpoch, baseRevision, date, includeOrderMarker)
  return Object.assign(
    () => createCloudSyncChangeArchive(changes, sourceEpoch, baseRevision, new Date(date.getTime()), includeOrderMarker),
    { archiveTime, ...(includeOrderMarker ? { archiveMetadataVersion: 1 as const } : {}) },
  )
}

async function defaultPendingChanges(limit: number) {
  return readCloudSyncPendingChanges(limit)
}

async function defaultAcknowledgeChange(change: CloudSyncPendingChange) {
  return acknowledgeCloudSyncChange(change)
}

async function acknowledgeIds(
  changes: CloudSyncPendingChange[],
  changeIds: string[],
  acknowledge: (change: CloudSyncPendingChange) => Promise<boolean>,
) {
  let count = 0
  const ids = new Set(changeIds)
  for (const change of changes) {
    if (ids.has(change.changeId) && await acknowledge(change)) count += 1
  }
  return count
}

function checkpointMatchesOwner(checkpoint: CloudSnapshotUploadCheckpoint, owner: { accountId: string; deviceId: string }) {
  return checkpoint.owner.accountId === owner.accountId &&
    checkpoint.owner.deviceId === owner.deviceId &&
    checkpoint.request.archiveKind === 'changes' &&
    Array.isArray(checkpoint.changeIds) && checkpoint.changeIds.length > 0
}

async function recoverCompletedCheckpoint(
  dependencies: CloudSyncPushDependencies,
  checkpoint: CloudSnapshotUploadCheckpoint,
) {
  const completed = await dependencies.client.completeUpload(checkpoint.session.uploadId)
  const pending = await (dependencies.pendingChanges ?? defaultPendingChanges)(PENDING_READ_LIMIT)
  const acknowledged = await acknowledgeIds(
    pending,
    checkpoint.changeIds ?? [],
    dependencies.acknowledgeChange ?? defaultAcknowledgeChange,
  )
  const now = (dependencies.now ?? Date.now)()
  await saveCloudSyncCursor(dependencies.state, {
    accountId: dependencies.owner.accountId,
    deviceId: dependencies.owner.deviceId,
    sourceEpoch: checkpoint.request.sourceEpoch,
    revision: completed.revision,
    lastSyncedAt: now,
  })
  await dependencies.checkpoints.clear()
  return { status: 'uploaded', revision: completed.revision, acknowledged, morePending: pending.length > acknowledged } as const
}

/**
 * Push one bounded outbox batch. A baseline full snapshot must already have set a local cursor;
 * a changed server head is reported as a branch instead of being silently overwritten.
 */
export async function pushCloudSyncPendingChanges(
  dependencies: CloudSyncPushDependencies,
): Promise<CloudSyncPushResult> {
  const { client, owner, state, checkpoints } = dependencies
  const remote = await client.getDevices()
  if (remote.primaryDeviceId !== owner.deviceId) return { status: 'not-primary' }

  const checkpoint = await checkpoints.load()
  let cursor = await loadCloudSyncCursor(state, owner)
  if (checkpoint) {
    if (!checkpointMatchesOwner(checkpoint, owner)) {
      await client.cancelUpload(checkpoint.session.uploadId).catch(() => undefined)
      await checkpoints.clear()
    } else {
      const upload = await client.getUpload(checkpoint.session.uploadId)
      if (upload.status === 'completed') {
        return recoverCompletedCheckpoint(dependencies, checkpoint)
      }
      if (
        checkpoint.request.sourceEpoch !== remote.sourceEpoch ||
        checkpoint.request.baseRevision !== remote.revision
      ) {
        await client.cancelUpload(checkpoint.session.uploadId).catch(() => undefined)
        await checkpoints.clear()
        return { status: 'branch-required', cursor, remote }
      }
      const pending = await (dependencies.pendingChanges ?? defaultPendingChanges)(PENDING_READ_LIMIT)
      const byId = new Map(pending.map((change) => [change.changeId, change]))
      const frozen = checkpoint.changeIds!.map((id) => byId.get(id)).filter(Boolean) as CloudSyncPendingChange[]
      if (frozen.length !== checkpoint.changeIds!.length) {
        await client.cancelUpload(checkpoint.session.uploadId).catch(() => undefined)
        await checkpoints.clear()
      } else {
        const createArchive = archiveFactory(
          frozen,
          checkpoint.request.sourceEpoch,
          checkpoint.request.baseRevision,
          checkpoint.archiveTime ?? (dependencies.now ?? Date.now)(),
          checkpoint.archiveMetadataVersion === 1,
        )
        const completed = await resumeCloudSnapshotUpload(client, owner, checkpoint, createArchive)
        const acknowledged = await acknowledgeIds(
          frozen,
          checkpoint.changeIds!,
          dependencies.acknowledgeChange ?? defaultAcknowledgeChange,
        )
        await saveCloudSyncCursor(state, {
          accountId: owner.accountId,
          deviceId: owner.deviceId,
          sourceEpoch: checkpoint.request.sourceEpoch,
          revision: completed.revision,
          lastSyncedAt: (dependencies.now ?? Date.now)(),
        })
        await checkpoints.clear()
        return { status: 'uploaded', revision: completed.revision, acknowledged, morePending: pending.length > frozen.length }
      }
    }
  }

  cursor = await loadCloudSyncCursor(state, owner)
  if (!cursor) return { status: 'baseline-required' }
  if (cursor.sourceEpoch !== remote.sourceEpoch || cursor.revision !== remote.revision) {
    return { status: 'branch-required', cursor, remote }
  }

  const pending = await (dependencies.pendingChanges ?? defaultPendingChanges)(PUSH_BATCH_SIZE)
  if (pending.length === 0) return { status: 'idle', revision: remote.revision }
  const now = (dependencies.now ?? Date.now)()
  const createArchive = archiveFactory(pending, remote.sourceEpoch, remote.revision, now)
  try {
    const completed = await uploadCloudSnapshot(
      client,
      owner,
      { sourceEpoch: remote.sourceEpoch, revision: remote.revision },
      'instant',
      createArchive,
      (value) => checkpoints.save(value),
      { archiveKind: 'changes', changeIds: pending.map((change) => change.changeId) },
    )
    const acknowledged = await acknowledgeIds(
      pending,
      pending.map((change) => change.changeId),
      dependencies.acknowledgeChange ?? defaultAcknowledgeChange,
    )
    await saveCloudSyncCursor(state, {
      accountId: owner.accountId,
      deviceId: owner.deviceId,
      sourceEpoch: remote.sourceEpoch,
      revision: completed.revision,
      lastSyncedAt: (dependencies.now ?? Date.now)(),
    })
    await checkpoints.clear()
    return {
      status: 'uploaded', revision: completed.revision, acknowledged,
      morePending: pending.length === PUSH_BATCH_SIZE || acknowledged < pending.length,
    }
  } catch (error) {
    if (error instanceof CloudSnapshotUploadError && error.code === 'upload_interrupted') {
      const cause = error.cause
      if (
        cause && typeof cause === 'object' && 'status' in cause &&
        (cause as { status?: unknown }).status === 409
      ) {
        if (error.checkpoint) await client.cancelUpload(error.checkpoint.session.uploadId).catch(() => undefined)
        await checkpoints.clear()
        return { status: 'branch-required', cursor, remote: await client.getDevices() }
      }
    }
    throw error
  }
}
