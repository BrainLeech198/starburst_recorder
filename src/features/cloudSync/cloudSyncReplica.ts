import type { CloudDeviceState } from './cloudSyncClient'
import type { CloudSyncConflictChoice, CloudSyncMergeConflict } from './cloudSyncMerge'
import { findCloudSyncMergeConflicts, planCloudSyncMerge } from './cloudSyncMerge'
import { applyCloudSyncMergeSafely, CloudSyncPartialApplyError } from './cloudSyncApply'
import type { CloudSyncApplyDependencies } from './cloudSyncApply'
import { downloadCloudSyncChanges } from './cloudSyncPull'
import type { CloudSyncPullClient, CloudSyncPullCursor } from './cloudSyncPull'
import { loadCloudSyncCursor, saveCloudSyncCursor } from './cloudSyncPush'
import type { CloudSyncPushStateStore } from './cloudSyncPush'
import { readCloudSyncPendingChanges } from './cloudSyncOutbox'
import type { CloudSyncPendingChange } from './cloudSyncOutbox'

export interface CloudSyncReplicaDependencies extends CloudSyncApplyDependencies {
  client: CloudSyncPullClient
  owner: { accountId: string; deviceId: string }
  state: CloudSyncPushStateStore
  pendingChanges?: () => Promise<CloudSyncPendingChange[]>
  applyDatabase: NonNullable<CloudSyncApplyDependencies['applyDatabase']>
  applyLocalStorage: NonNullable<CloudSyncApplyDependencies['applyLocalStorage']>
  now?: () => number
  maxBatches?: number
}

export type CloudSyncReplicaResult =
  | { status: 'primary-device' }
  | { status: 'baseline-required' }
  | { status: 'pending-limit'; limit: number }
  | { status: 'branch-required'; local: CloudSyncPullCursor; remote: CloudDeviceState; reason: 'source-epoch' | 'remote-revision-behind' }
  | { status: 'idle'; revision: number }
  | { status: 'conflicts-required'; conflicts: CloudSyncMergeConflict[]; nextRevision: number; remoteRevision: number; hasMore: boolean }
  | {
      status: 'applied'
      nextRevision: number
      remoteRevision: number
      hasMore: boolean
      appliedCount: number
      keptLocalCount: number
      conflictCount: number
      snapshotFilename: string
    }

export interface CloudSyncConflictChoiceVersion {
  localChangeId: string
  remoteChangeId: string
}

export class CloudSyncReplicaPartialError extends Error {
  constructor(readonly snapshotFilename: string, readonly stage: 'local-storage' | 'cursor') {
    super(stage)
    this.name = 'CloudSyncReplicaPartialError'
  }
}

export class CloudSyncReplicaPrimaryCursorError extends Error {
  constructor(readonly primaryState: CloudDeviceState) {
    super('primary_cursor_save_failed')
    this.name = 'CloudSyncReplicaPrimaryCursorError'
  }
}

/** Download, plan, protect, apply, and checkpoint one bounded replica sync step. */
export async function syncCloudReplicaOnce(
  dependencies: CloudSyncReplicaDependencies,
  choices: Record<string, CloudSyncConflictChoice> = {},
  choiceVersions: Record<string, CloudSyncConflictChoiceVersion> = {},
): Promise<CloudSyncReplicaResult> {
  const remote = await dependencies.client.getDevices()
  if (remote.primaryDeviceId === dependencies.owner.deviceId) return { status: 'primary-device' }

  const cursor = await loadCloudSyncCursor(dependencies.state, dependencies.owner)
  if (!cursor) return { status: 'baseline-required' }
  const readPending = dependencies.pendingChanges ?? (() => readCloudSyncPendingChanges(1000))
  const pending = await readPending()
  if (pending.length >= 1000) return { status: 'pending-limit', limit: 1000 }
  const pulled = await downloadCloudSyncChanges(
    dependencies.client,
    cursor,
    pending,
    dependencies.maxBatches,
  )
  if (pulled.status === 'idle') return pulled
  if (pulled.status === 'branch-required') {
    return { status: 'branch-required', local: pulled.local, remote: pulled.remote, reason: pulled.reason }
  }

  const archives = pulled.batches.map(({ archive }) => archive)
  const conflicts = findCloudSyncMergeConflicts(archives, pending)
  const currentChoices = { ...choices }
  for (const conflict of conflicts) {
    const selectedVersions = choiceVersions[conflict.key]
    if (selectedVersions && (
      selectedVersions.localChangeId !== conflict.local.changeId ||
      selectedVersions.remoteChangeId !== conflict.remote.changeId
    )) delete currentChoices[conflict.key]
  }
  if (conflicts.some(({ key }) => currentChoices[key] !== 'local' && currentChoices[key] !== 'remote')) {
    return {
      status: 'conflicts-required',
      conflicts,
      nextRevision: pulled.nextRevision,
      remoteRevision: pulled.remoteRevision,
      hasMore: pulled.hasMore,
    }
  }
  const plan = planCloudSyncMerge(await dependencies.exportLocalData(), archives, pending, currentChoices)
  if (plan.status === 'conflicts-required') throw new TypeError('Cloud sync conflict plan changed during preparation')

  const remoteKeys = new Set(pulled.batches.flatMap(({ archive }) => archive.changes.map(({ key }) => key)))
  const capturedPendingByKey = new Map(pending.filter(({ key }) => remoteKeys.has(key)).map(({ key, changeId }) => [key, changeId]))
  let applied: Awaited<ReturnType<typeof applyCloudSyncMergeSafely>>
  try {
    applied = await applyCloudSyncMergeSafely(plan, {
      ...dependencies,
      async validateBeforeApply() {
        const current = await readPending()
        const currentByKey = new Map(current.filter(({ key }) => remoteKeys.has(key)).map(({ key, changeId }) => [key, changeId]))
        if (currentByKey.size !== capturedPendingByKey.size) return false
        for (const [key, changeId] of capturedPendingByKey) {
          if (currentByKey.get(key) !== changeId) return false
        }
        return true
      },
    })
  } catch (error) {
    if (error instanceof CloudSyncPartialApplyError) {
      throw new CloudSyncReplicaPartialError(error.snapshotFilename, error.stage)
    }
    throw error
  }
  try {
    await saveCloudSyncCursor(dependencies.state, {
      accountId: dependencies.owner.accountId,
      deviceId: dependencies.owner.deviceId,
      sourceEpoch: pulled.sourceEpoch,
      revision: pulled.nextRevision,
      lastSyncedAt: (dependencies.now ?? Date.now)(),
    })
  } catch {
    throw new CloudSyncReplicaPartialError(applied.snapshotFilename, 'cursor')
  }
  return {
    status: 'applied',
    nextRevision: pulled.nextRevision,
    remoteRevision: pulled.remoteRevision,
    hasMore: pulled.hasMore,
    appliedCount: plan.appliedChangeKeys.length,
    keptLocalCount: plan.keptLocalKeys.length,
    conflictCount: plan.conflicts.length,
    snapshotFilename: applied.snapshotFilename,
  }
}
