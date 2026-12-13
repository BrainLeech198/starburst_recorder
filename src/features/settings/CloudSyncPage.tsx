import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import PageShell from '@/shared/ui/PageShell'
import SettingCard, { SettingGroup } from '@/shared/ui/SettingCard'
import SettingRow from '@/shared/ui/SettingRow'
import ConfirmDialog from '@/shared/ui/ConfirmDialog'
import { useI18n } from '@/shared/i18n/context'
import { useToast } from '@/app/providers/ToastProvider'
import { store } from '@/core/db'
import { getCloudSyncDeviceId } from '@/features/cloudSync/cloudSyncDevice'
import { createCloudSyncStateNamespace } from '@/features/cloudSync/cloudSyncStateNamespace'
import {
  createCloudSyncEndpointRuntime,
  loadCloudSyncEndpointSelection,
  saveCloudSyncEndpointSelection,
} from '@/features/cloudSync/cloudSyncEndpoint'
import type { CloudSyncEndpointSelection } from '@/features/cloudSync/cloudSyncEndpoint'
import type { CloudSyncLoginSummary } from '@/features/cloudSync/cloudSyncAuth'
import type {
  CloudDevice,
  CloudSyncIdentityChannel,
  CloudSyncIdentitySummary,
  CloudSyncSession,
  CloudRecoveryPointSummary,
  OtpChallenge,
  RecoverySlot,
  SnapshotSummary,
  TrashedSnapshotSummary,
} from '@/features/cloudSync/cloudSyncClient'
import type { BackupSections } from '@/core/db/store'
import { CloudSyncClientError as ClientError } from '@/features/cloudSync/cloudSyncClient'
import { createCloudSnapshotCheckpointStore } from '@/features/cloudSync/cloudSnapshotCheckpoint'
import { createCloudBackupArchiveFactory, resumeCloudSnapshotUpload, uploadCloudSnapshot } from '@/features/cloudSync/cloudSnapshotUpload'
import { exportCloudBackupPayload } from '@/features/cloudSync/cloudBackupData'
import { acknowledgeCloudSyncChange, readCloudSyncPendingChanges } from '@/features/cloudSync/cloudSyncOutbox'
import { loadCloudSyncCursor, saveCloudSyncCursor } from '@/features/cloudSync/cloudSyncPush'
import { syncCloudReplicaOnce } from '@/features/cloudSync/cloudSyncReplica'
import { CloudSyncReplicaPartialError, CloudSyncReplicaPrimaryCursorError } from '@/features/cloudSync/cloudSyncReplica'
import type { CloudSyncConflictChoiceVersion } from '@/features/cloudSync/cloudSyncReplica'
import type { CloudSyncConflictChoice, CloudSyncMergeConflict } from '@/features/cloudSync/cloudSyncMerge'
import { applyCloudSyncDatabaseChanges, applyCloudSyncLocalStorageChanges } from '@/features/cloudSync/cloudSyncLocalApply'
import { CloudRestoreGuardError, restoreCloudSnapshotSafely } from '@/features/cloudSync/cloudSyncRestore'
import type { ValidatedCloudBackup } from '@/features/cloudSync/cloudSyncRestore'
import { createCloudRecoveryPointBackupZip, restoreCloudRecoveryPointSafely } from '@/features/cloudSync/cloudRecoveryPointRestore'
import { CloudSyncApplyGuardError } from '@/features/cloudSync/cloudSyncApply'
import { ALL_SECTIONS } from '@/features/diary/diaryBackup'
import { applyPrefs } from '@/features/settings/userPrefs'
import { flushAssistantChatWrites, importChatSessions } from '@/features/assistant/assistantChatStore'
import { saveBinaryStreamFile, describeSave } from '@/platform/saveFile'
import { desktopBridge } from '@/platform/desktop'
import { getLocalServerTrust } from '@/platform/localServerTrust'
import LocalSyncClientPanel from './LocalSyncClientPanel'
import type { MessageKey } from '@/shared/i18n/messages/zh'
import {
  notifyCloudSyncStateChanged,
  notifyCloudSyncSessionChanged,
  notifyCloudSyncUiBusy,
  useCloudSyncAutoSyncStatus,
} from '@/features/cloudSync/cloudSyncAutoSyncContext'

const ENABLED_KEY = 'cloud-sync-enabled-v1'
const CLOUD_API = ((import.meta.env.VITE_CLOUD_SYNC_API as string | undefined) ?? '').trim()
const EMAIL_OTP_ENABLED = import.meta.env.DEV || import.meta.env.VITE_CLOUD_SYNC_EMAIL_OTP_ENABLED === 'true'
const PHONE_OTP_ENABLED = import.meta.env.DEV || import.meta.env.VITE_CLOUD_SYNC_PHONE_OTP_ENABLED === 'true'
const SLOT_LABELS: Record<RecoverySlot, MessageKey> = {
  instant: 'cloudSync.slotInstant',
  manual: 'cloudSync.slotManual',
  'scheduled-today-00': 'cloudSync.slotToday00',
  'scheduled-today-12': 'cloudSync.slotToday12',
  'scheduled-yesterday-12': 'cloudSync.slotYesterday12',
  'scheduled-two-days-12': 'cloudSync.slotTwoDays12',
  'scheduled-three-days-12': 'cloudSync.slotThreeDays12',
}

function devicePlatform(): 'web' | 'android' | 'desktop' | 'unknown' {
  if (desktopBridge()?.isDesktop) return 'desktop'
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') return 'android'
  if (typeof navigator !== 'undefined') return 'web'
  return 'unknown'
}

function errorCode(error: unknown, translate: ReturnType<typeof useI18n>['t']) {
  if (error instanceof ClientError && error.code === 'identity_already_linked') return translate('cloudSync.identityAlreadyLinked')
  if (error instanceof ClientError && error.code === 'identity_channel_already_bound') return translate('cloudSync.identityChannelBound')
  if (error instanceof ClientError && error.code === 'primary_device_cannot_be_revoked') return translate('cloudSync.revokePrimaryBlocked')
  if (error instanceof ClientError && error.code === 'cannot_revoke_current_device') return translate('cloudSync.revokeCurrentBlocked')
  if (error instanceof ClientError && (error.code === 'device_not_found' || error.code === 'device_state_changed')) return translate('cloudSync.revokeDeviceStale')
  if (error instanceof ClientError && error.status === 409) return translate('cloudSync.errorConflict')
  if (error instanceof ClientError && error.status === 429) return translate('cloudSync.errorQuota')
  return translate('cloudSync.errorGeneral')
}

function formatTime(value: number, locale: string) {
  try { return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(value) }
  catch { return new Date(value).toLocaleString() }
}

function recoveryPointLabel(point: CloudRecoveryPointSummary, locale: string, t: ReturnType<typeof useI18n>['t']) {
  if (point.kind === 'instant') return t('cloudSync.slotInstant')
  if (point.scheduledAt === undefined) return t('cloudSync.slotManual')
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000)
  const todayMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 8 * 60 * 60 * 1000
  const labels: Array<[number, MessageKey]> = [
    [todayMidnight, 'cloudSync.slotToday00'],
    [todayMidnight + 12 * 60 * 60 * 1000, 'cloudSync.slotToday12'],
    [todayMidnight - 12 * 60 * 60 * 1000, 'cloudSync.slotYesterday12'],
    [todayMidnight - 36 * 60 * 60 * 1000, 'cloudSync.slotTwoDays12'],
    [todayMidnight - 60 * 60 * 60 * 1000, 'cloudSync.slotThreeDays12'],
  ]
  const label = labels.find(([timestamp]) => timestamp === point.scheduledAt)?.[1]
  return label ? t(label) : formatTime(point.scheduledAt, locale)
}

function sanitizeConflictValue(value: unknown, key = '', depth = 0): unknown {
  if (/(api.?key|token|secret|password|credential|authorization)/i.test(key)) return '[hidden]'
  if (/(^images?$|photo|avatar|base64|data.?url|blob|thumbnail)/i.test(key)) {
    return Array.isArray(value) ? `[${value.length} media items]` : '[media hidden]'
  }
  if (typeof value === 'string') return value.length > 600 ? `${value.slice(0, 600)}…` : value
  if (Array.isArray(value)) return depth > 2 ? `[${value.length} items]` : value.slice(0, 10).map((item) => sanitizeConflictValue(item, '', depth + 1))
  if (value && typeof value === 'object') {
    if (depth > 3) return '[nested value]'
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [
      childKey,
      sanitizeConflictValue(child, childKey, depth + 1),
    ]))
  }
  return value
}

function conflictValue(change: CloudSyncMergeConflict['local'], t: ReturnType<typeof useI18n>['t']) {
  if (change.operation === 'delete') return t('data.conflictDeleted')
  if (change.source === 'localStorage' && typeof change.record === 'string') {
    return t('cloudSync.replicaHiddenValue', { count: change.record.length })
  }
  try { return JSON.stringify(sanitizeConflictValue(change.record), null, 2) ?? '' }
  catch { return '' }
}

export default function CloudSyncPage() {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const [endpointSelection, setEndpointSelection] = useState<CloudSyncEndpointSelection | null>(null)
  const runtime = useMemo(() => endpointSelection
    ? createCloudSyncEndpointRuntime(endpointSelection, CLOUD_API)
    : null, [endpointSelection])
  const syncState = useMemo(() => createCloudSyncStateNamespace(store, runtime?.stateNamespace), [runtime])
  const checkpoints = useMemo(() => createCloudSnapshotCheckpointStore(syncState), [syncState])
  const [enabled, setEnabled] = useState(false)
  const [enabledLoaded, setEnabledLoaded] = useState(false)
  const [session, setSession] = useState<CloudSyncSession | CloudSyncLoginSummary | null>(null)
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null)
  const [authChannel, setAuthChannel] = useState<CloudSyncIdentityChannel>('email')
  const [identifier, setIdentifier] = useState('')
  const [code, setCode] = useState('')
  const [localPairingCode, setLocalPairingCode] = useState('')
  const [pairingInputOpen, setPairingInputOpen] = useState(false)
  const [pairingCodeError, setPairingCodeError] = useState(false)
  const [identities, setIdentities] = useState<CloudSyncIdentitySummary[]>([])
  const [linkChannel, setLinkChannel] = useState<CloudSyncIdentityChannel | null>(null)
  const [linkIdentifier, setLinkIdentifier] = useState('')
  const [linkChallenge, setLinkChallenge] = useState<OtpChallenge | null>(null)
  const [linkCode, setLinkCode] = useState('')
  const [devices, setDevices] = useState<Awaited<ReturnType<NonNullable<typeof runtime>['client']['getDevices']>> | null>(null)
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([])
  const [recoveryPoints, setRecoveryPoints] = useState<CloudRecoveryPointSummary[]>([])
  const [trash, setTrash] = useState<TrashedSnapshotSummary[]>([])
  const [busy, setBusyState] = useState(false)
  const autoSyncStatus = useCloudSyncAutoSyncStatus()
  const operationBusy = busy || autoSyncStatus === 'working'
  const [pendingUpload, setPendingUpload] = useState<RecoverySlot | null>(null)
  const [pendingRevoke, setPendingRevoke] = useState<CloudDevice | null>(null)
  const [pendingRestore, setPendingRestore] = useState<
    | { kind: 'snapshot'; snapshotId: string; fromTrash: boolean }
    | { kind: 'recoveryPoint'; recoveryPointId: string }
    | null
  >(null)
  const [snapshotConfirmation, setSnapshotConfirmation] = useState<string | null>(null)
  const [snapshotConfirmationKind, setSnapshotConfirmationKind] = useState<'restore' | 'replica'>('restore')
  const [replicaWorking, setReplicaWorking] = useState(false)
  const [replicaMode, setReplicaMode] = useState<'replica' | 'promote' | null>(null)
  const [replicaConflicts, setReplicaConflicts] = useState<CloudSyncMergeConflict[]>([])
  const [replicaChoices, setReplicaChoices] = useState<Record<string, CloudSyncConflictChoice>>({})
  const [replicaChoiceVersions, setReplicaChoiceVersions] = useState<Record<string, CloudSyncConflictChoiceVersion>>({})
  const snapshotConfirmationResolver = useRef<((saved: boolean) => void) | null>(null)
  const deviceId = useMemo(() => {
    try { return getCloudSyncDeviceId() } catch { return null }
  }, [])

  function setBusy(next: boolean) {
    setBusyState(next)
    notifyCloudSyncUiBusy(next)
  }

  useEffect(() => {
    let active = true
    void Promise.all([
      store.getCloudSyncState(ENABLED_KEY),
      loadCloudSyncEndpointSelection(store),
    ]).then(([value, selection]) => {
      if (active) {
        setEnabled(value === 'true')
        setEnabledLoaded(true)
        setEndpointSelection(selection)
      }
    }).catch(() => {
      if (active) {
        setEnabledLoaded(true)
        setEndpointSelection({ kind: 'official' })
      }
    })
    return () => { active = false }
  }, [])

  const refresh = useCallback(async () => {
    if (!runtime || !enabled) return
    const [nextDevices, nextSnapshots, nextTrash, nextIdentities, nextRecoveryPoints] = await Promise.all([
      runtime.client.getDevices(), runtime.client.listSnapshots(), runtime.client.listTrashSnapshots(),
      runtime.client.getAccountIdentities(),
      runtime.client.listRecoveryPoints().catch((error) => {
        // Keep older deployed Workers usable while the recovery-point API rolls out.
        if (error instanceof ClientError && error.status === 404) return []
        throw error
      }),
    ])
    setDevices(nextDevices)
    setSnapshots(nextSnapshots)
    setTrash(nextTrash)
    setRecoveryPoints(nextRecoveryPoints)
    setIdentities(nextIdentities)
  }, [enabled, runtime])

  useEffect(() => {
    if (autoSyncStatus !== 'synced' || !enabled || busy) return
    const timer = window.setTimeout(() => { void refresh().catch(() => undefined) }, 0)
    return () => window.clearTimeout(timer)
  }, [autoSyncStatus, busy, enabled, refresh])

  useEffect(() => {
    if (!runtime || !enabled) return
    let active = true
    void runtime.auth.resumeSession().then(async (next) => {
      if (!active) return
      setSession(next)
      if (next) await refresh()
    }).catch((error) => {
      if (active) showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    })
    return () => { active = false }
  }, [enabled, refresh, runtime, showToast, t])

  async function setSyncEnabled(next: boolean) {
    setBusy(true)
    try {
      await store.setCloudSyncState(ENABLED_KEY, String(next))
      setEnabled(next)
      notifyCloudSyncStateChanged()
      if (!next) {
        setSession(null); setDevices(null); setSnapshots([]); setRecoveryPoints([]); setTrash([]); setIdentities([])
        setIdentifier(''); setChallenge(null); setCode(''); setLocalPairingCode(''); cancelIdentityLink()
      }
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  async function requestCode() {
    if (!runtime || endpointSelection?.kind === 'local' || operationBusy) return
    setBusy(true)
    try {
      if (authChannel === 'phone' && !PHONE_OTP_ENABLED) throw new ClientError('otp_channel_unavailable', 503)
      if (authChannel === 'email' && !EMAIL_OTP_ENABLED) throw new ClientError('otp_channel_unavailable', 503)
      setChallenge(await runtime.auth.requestOtp(authChannel, identifier))
      showToast({ message: t('cloudSync.codeRequested') })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  async function signIn() {
    const localPairing = endpointSelection?.kind === 'local'
    if (
      !runtime || !deviceId || operationBusy ||
      (localPairing ? !/^\d{8}$/.test(localPairingCode) : !challenge)
    ) return
    setBusy(true)
    try {
      if (localPairing && endpointSelection?.kind === 'local') {
        const trust = await getLocalServerTrust(endpointSelection.origin)
        if (!trust.trusted) {
          showToast({ message: t('localServer.clientTrustError') })
          return
        }
      }
      const device = {
        deviceId,
        deviceName: t(devicePlatform() === 'desktop'
          ? 'cloudSync.deviceNameDesktop'
          : devicePlatform() === 'android'
            ? 'cloudSync.deviceNameAndroid'
            : 'cloudSync.deviceNameWeb'),
        platform: devicePlatform(),
      }
      const login = localPairing
        ? await runtime.auth.verifyLocalPairing(localPairingCode, device)
        : await runtime.auth.verifyOtp(authChannel, identifier, challenge!.challengeId, code, device)
      setSession(login)
      notifyCloudSyncSessionChanged(login)
      setChallenge(null)
      setIdentifier('')
      setCode('')
      setLocalPairingCode('')
      setPairingInputOpen(false)
      setPairingCodeError(false)
      await refresh()
    } catch (error) {
      if (error instanceof ClientError && error.code === 'local_pairing_code_invalid') {
        setLocalPairingCode('')
        setPairingCodeError(true)
      } else {
        showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
      }
    } finally { setBusy(false) }
  }

  async function signOut() {
    if (!runtime || operationBusy) return
    setBusy(true)
    try {
      await runtime.auth.logout()
      setSession(null); setDevices(null); setSnapshots([]); setRecoveryPoints([]); setTrash([]); setIdentities([])
      setIdentifier(''); setChallenge(null); setCode(''); setLocalPairingCode(''); cancelIdentityLink()
      notifyCloudSyncSessionChanged(null)
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  async function revokeCloudDevice(target: CloudDevice) {
    if (!runtime || operationBusy) return
    setBusy(true)
    try {
      setDevices(await runtime.client.revokeDevice(target.deviceId))
      showToast({ message: t('cloudSync.revokeDeviceDone', { name: target.deviceName }) })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally {
      setBusy(false)
      setPendingRevoke(null)
    }
  }

  async function requestIdentityLinkCode() {
    if (!runtime || !linkChannel || operationBusy) return
    setBusy(true)
    try {
      if (linkChannel === 'phone' && !PHONE_OTP_ENABLED) throw new ClientError('otp_channel_unavailable', 503)
      if (linkChannel === 'email' && !EMAIL_OTP_ENABLED) throw new ClientError('otp_channel_unavailable', 503)
      setLinkChallenge(await runtime.client.requestIdentityLinkOtp(linkChannel, linkIdentifier))
      showToast({ message: t('cloudSync.codeRequested') })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  async function verifyIdentityLink() {
    if (!runtime || !linkChannel || !linkChallenge || operationBusy) return
    setBusy(true)
    try {
      await runtime.client.verifyIdentityLinkOtp(linkChannel, linkIdentifier, linkChallenge.challengeId, linkCode)
      setLinkChannel(null)
      setLinkIdentifier('')
      setLinkChallenge(null)
      setLinkCode('')
      await refresh()
      showToast({ message: t('cloudSync.identityLinked') })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  function cancelIdentityLink() {
    setLinkChannel(null)
    setLinkIdentifier('')
    setLinkChallenge(null)
    setLinkCode('')
  }

  async function activateEndpoint(selection: CloudSyncEndpointSelection) {
    if (operationBusy || endpointSelection === null) return
    setBusy(true)
    try {
      await saveCloudSyncEndpointSelection(store, selection)
      setEndpointSelection(selection)
      setSession(null)
      setDevices(null)
      setSnapshots([])
      setRecoveryPoints([])
      setTrash([])
      setIdentities([])
      setChallenge(null)
      setIdentifier('')
      setCode('')
      setLocalPairingCode('')
      setPairingInputOpen(false)
      setPairingCodeError(false)
      cancelIdentityLink()
      notifyCloudSyncSessionChanged(null)
      notifyCloudSyncStateChanged()
      showToast({ message: t('localServer.clientTargetChanged') })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally {
      setBusy(false)
    }
  }

  async function upload(slot: RecoverySlot) {
    if (!runtime || !session || operationBusy || !devices) return
    if (devices.primaryDeviceId !== session.deviceId) {
      showToast({ message: t('cloudSync.primaryOnly') })
      return
    }
    setBusy(true)
    try {
      const sourceState = { sourceEpoch: devices.sourceEpoch, revision: devices.revision }
      const owner = { accountId: session.accountId, deviceId: session.deviceId }
      const pendingBeforeSnapshot = await readCloudSyncPendingChanges(500)
      const checkpoint = await checkpoints.load()
      const payload = await exportCloudBackupPayload()
      const archiveTime = checkpoint?.archiveTime ?? Date.now()
      const archiveSourceState = checkpoint
        ? checkpoint.archiveMetadataVersion === 1
          ? { sourceEpoch: checkpoint.request.sourceEpoch, revision: checkpoint.request.baseRevision }
          : undefined
        : sourceState
      const createArchive = createCloudBackupArchiveFactory(
        payload,
        t('cloudSync.archiveName'),
        ALL_SECTIONS,
        new Date(archiveTime),
        archiveSourceState,
      )
      let completed: Awaited<ReturnType<typeof uploadCloudSnapshot>>
      if (checkpoint) {
        if (
          checkpoint.owner.accountId !== owner.accountId || checkpoint.owner.deviceId !== owner.deviceId ||
          checkpoint.request.slot !== slot || checkpoint.request.sourceEpoch !== sourceState.sourceEpoch ||
          checkpoint.request.baseRevision > sourceState.revision
        ) throw new ClientError('source_state_changed', 409)
        completed = await resumeCloudSnapshotUpload(runtime.client, owner, checkpoint, createArchive)
      } else {
        completed = await uploadCloudSnapshot(runtime.client, owner, sourceState, slot, createArchive, checkpoints.save)
      }
      for (const change of pendingBeforeSnapshot) await acknowledgeCloudSyncChange(change)
      await saveCloudSyncCursor(syncState, {
        accountId: owner.accountId,
        deviceId: owner.deviceId,
        sourceEpoch: sourceState.sourceEpoch,
        revision: completed.revision,
        lastSyncedAt: Date.now(),
      })
      await checkpoints.clear()
      await refresh()
      showToast({ message: t('cloudSync.uploadComplete') })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false); setPendingUpload(null) }
  }

  async function download(snapshotId: string) {
    if (!runtime || operationBusy) return
    setBusy(true)
    try {
      const archive = await runtime.client.downloadSnapshot(snapshotId)
      const outcome = await saveBinaryStreamFile({
        filename: `starburst-cloud-${snapshotId}.zip`,
        mime: 'application/zip',
        chunks: archive.body,
      })
      showToast({ message: describeSave(outcome, t('cloudSync.archiveName'), t) })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  async function downloadFromTrash(snapshotId: string) {
    if (!runtime || operationBusy) return
    setBusy(true)
    try {
      const archive = await runtime.client.downloadTrashedSnapshot(snapshotId)
      const outcome = await saveBinaryStreamFile({
        filename: `starburst-cloud-trash-${snapshotId}.zip`,
        mime: 'application/zip',
        chunks: archive.body,
      })
      showToast({ message: describeSave(outcome, t('cloudSync.archiveName'), t) })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  async function downloadRecoveryPoint(recoveryPointId: string) {
    if (!runtime || operationBusy) return
    setBusy(true)
    try {
      const archive = await createCloudRecoveryPointBackupZip(
        runtime.client,
        recoveryPointId,
        t('cloudSync.archiveName'),
      )
      const outcome = await saveBinaryStreamFile({
        filename: archive.filename,
        mime: archive.mime,
        chunks: archive.chunks,
      })
      showToast({ message: describeSave(outcome, t('cloudSync.archiveName'), t) })
    } catch (error) {
      showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })
    } finally { setBusy(false) }
  }

  function askSnapshotSaved(filename: string, kind: 'restore' | 'replica' = 'restore'): Promise<boolean> {
    return new Promise((resolve) => {
      snapshotConfirmationResolver.current = resolve
      setSnapshotConfirmationKind(kind)
      setSnapshotConfirmation(filename)
    })
  }

  async function promoteAfterReplicaSync() {
    if (!runtime || !session) return false
    const owner = { accountId: session.accountId, deviceId: session.deviceId }
    const latest = await runtime.client.getDevices()
    const cursor = await loadCloudSyncCursor(syncState, owner)
    if (!cursor || cursor.sourceEpoch !== latest.sourceEpoch || cursor.revision !== latest.revision) {
      showToast({ message: t('cloudSync.replicaPromoteStale') })
      return false
    }
    const promoted = await runtime.client.becomePrimary({
      sourceEpoch: latest.sourceEpoch,
      revision: latest.revision,
    })
    try {
      await saveCloudSyncCursor(syncState, {
        ...owner,
        sourceEpoch: promoted.sourceEpoch,
        revision: promoted.revision,
        lastSyncedAt: Date.now(),
      })
    } catch {
      setDevices(promoted)
      throw new CloudSyncReplicaPrimaryCursorError(promoted)
    }
    await refresh().catch(() => setDevices(promoted))
    setReplicaMode(null)
    setReplicaConflicts([])
    setReplicaChoices({})
    setReplicaChoiceVersions({})
    showToast({ message: t('cloudSync.replicaPromoted') })
    return true
  }

  async function syncReplica(
    mode: 'replica' | 'promote' = replicaMode ?? 'replica',
    choices = replicaChoices,
    choiceVersions = replicaChoiceVersions,
  ) {
    if (!runtime || !session || !devices || operationBusy) return
    setBusy(true)
    setReplicaWorking(true)
    setReplicaMode(mode)
    try {
      const result = await syncCloudReplicaOnce({
        client: runtime.client,
        owner: { accountId: session.accountId, deviceId: session.deviceId },
        state: syncState,
        pendingChanges: () => readCloudSyncPendingChanges(1000),
        snapshotName: t('cloudSync.localSnapshotName'),
        exportLocalData: exportCloudBackupPayload,
        saveSnapshot: (file) => saveBinaryStreamFile({
          filename: file.filename,
          mime: file.mime,
          chunks: file.chunks,
        }),
        confirmExternalSnapshot: (_outcome, filename) => askSnapshotSaved(filename, 'replica'),
        applyDatabase: applyCloudSyncDatabaseChanges,
        async applyLocalStorage(plan) { return applyCloudSyncLocalStorageChanges(plan) },
        maxBatches: 20,
      }, choices, choiceVersions)

      if (result.status === 'conflicts-required') {
        setReplicaConflicts(result.conflicts)
        setReplicaChoices({})
        setReplicaChoiceVersions({})
        return
      }
      setReplicaConflicts([])
      setReplicaChoices({})
      setReplicaChoiceVersions({})
      if (result.status === 'baseline-required') {
        setReplicaMode(null)
        showToast({ message: t('cloudSync.replicaBaselineRequired') })
      } else if (result.status === 'pending-limit') {
        setReplicaMode(null)
        showToast({ message: t('cloudSync.replicaPendingLimit', { limit: result.limit }) })
      } else if (result.status === 'branch-required') {
        setReplicaMode(null)
        showToast({ message: t('cloudSync.autoSyncBranch') })
      } else if (result.status === 'primary-device') {
        setReplicaMode(null)
        await refresh()
      } else if (result.status === 'idle') {
        if (mode === 'promote') await promoteAfterReplicaSync()
        else {
          setReplicaMode(null)
          showToast({ message: t('cloudSync.replicaUpToDate') })
        }
      } else if (result.status === 'applied') {
        if (result.hasMore) {
          showToast({ message: t('cloudSync.replicaMore', { next: result.nextRevision, remote: result.remoteRevision }) })
        } else if (mode === 'promote') {
          await promoteAfterReplicaSync()
        } else {
          setReplicaMode(null)
          showToast({ message: t('cloudSync.replicaApplied', { count: result.appliedCount }) })
        }
      }
    } catch (error) {
      setReplicaConflicts([])
      setReplicaChoices({})
      setReplicaChoiceVersions({})
      setReplicaMode(null)
      if (error instanceof CloudSyncReplicaPartialError) {
        showToast({ message: t('cloudSync.replicaPartialApply', { name: error.snapshotFilename }) })
      } else if (error instanceof CloudSyncReplicaPrimaryCursorError) {
        setDevices(error.primaryState)
        showToast({ message: t('cloudSync.replicaPromotedCursorFailed') })
      } else {
        const detail = error instanceof CloudSyncApplyGuardError && error.code === 'local_state_changed'
          ? t('cloudSync.replicaStaleEdit')
          : error instanceof ClientError && error.status === 409 && mode === 'promote'
            ? t('cloudSync.replicaPromoteStale')
            : errorCode(error, t)
        showToast({ message: t('cloudSync.error', { detail }) })
      }
    } finally {
      setReplicaWorking(false)
      setBusy(false)
    }
  }

  function finishSnapshotConfirmation(saved: boolean) {
    const resolve = snapshotConfirmationResolver.current
    snapshotConfirmationResolver.current = null
    setSnapshotConfirmation(null)
    resolve?.(saved)
  }

  async function applyRestoredCloudData(incoming: ValidatedCloudBackup) {
    const payload = incoming.payload
    const sections: BackupSections = {
      diary: { entries: payload.entries, stamps: payload.stamps, days: payload.days, presets: payload.presets },
      schedule: { items: payload.schedules },
      health: {
        profile: payload.profile,
        foods: payload.foods,
        meals: payload.meals,
        intakes: payload.intakes,
        sleeps: payload.sleeps,
        measurements: payload.measurements ?? [],
      },
      training: { entries: payload.trainings },
      finance: { entries: payload.finance },
    }
    const stats = await store.replaceCloudSyncSections(sections)
    const chats = importChatSessions(payload.chats ?? [], 'replace', { trackCloudChanges: false })
    await flushAssistantChatWrites()
    const prefs = applyPrefs(payload.prefs ?? {}, 'replace', 'general', false)
    const aiModels = applyPrefs(payload.aiModels ?? {}, 'replace', 'aiModels', false)
    return { stats, chats, prefs, aiModels, skipped: incoming.skipped }
  }

  function cloudRestoreOptions() {
    return {
      snapshotName: t('cloudSync.localSnapshotName'),
      exportLocalData: exportCloudBackupPayload,
      saveSnapshot: (file: { filename: string; mime: string; chunks: Iterable<Uint8Array> }) => saveBinaryStreamFile({
        filename: file.filename,
        mime: file.mime,
        chunks: file.chunks,
      }),
      confirmExternalSnapshot: (_outcome: unknown, filename: string) => askSnapshotSaved(filename),
      applyCloudData: applyRestoredCloudData,
    }
  }

  async function finishCloudRestore(restored: { snapshotFilename: string; sourceEpoch: number; revision: number }) {
    if (!session) return
    try {
      await saveCloudSyncCursor(syncState, {
        accountId: session.accountId,
        deviceId: session.deviceId,
        sourceEpoch: restored.sourceEpoch,
        revision: restored.revision,
        lastSyncedAt: Date.now(),
      })
    } catch {
      throw new CloudSyncReplicaPartialError(restored.snapshotFilename, 'cursor')
    }
    await refresh().catch(() => undefined)
    showToast({ message: t('cloudSync.restoreComplete') })
  }

  function showRestoreError(error: unknown) {
    if (error instanceof CloudSyncReplicaPartialError) {
      showToast({ message: t('cloudSync.replicaPartialApply', { name: error.snapshotFilename }) })
      return
    }
    const code = error instanceof CloudRestoreGuardError
      ? error.code === 'local_snapshot_canceled'
        ? t('cloudSync.snapshotSaveCanceled')
        : error.code === 'local_snapshot_unconfirmed'
          ? t('cloudSync.snapshotSaveRequired')
          : error.code === 'invalid_cloud_data'
            ? t('cloudSync.restoreUnreadable')
            : t('cloudSync.errorGeneral')
      : errorCode(error, t)
    showToast({ message: t('cloudSync.error', { detail: code }) })
  }

  async function restoreSnapshot(snapshotId: string, fromTrash: boolean) {
    if (!runtime || !session) return
    setPendingRestore(null)
    try {
      const restored = await restoreCloudSnapshotSafely(
        {
          downloadSnapshot: (id) => fromTrash
            ? runtime.client.downloadTrashedSnapshot(id)
            : runtime.client.downloadSnapshot(id),
        },
        snapshotId,
        cloudRestoreOptions(),
      )
      await finishCloudRestore(restored)
    } catch (error) {
      showRestoreError(error)
    } finally {
      setBusy(false)
    }
  }

  async function restoreRecoveryPoint(recoveryPointId: string) {
    if (!runtime || !session) return
    setPendingRestore(null)
    try {
      const restored = await restoreCloudRecoveryPointSafely(
        runtime.client,
        recoveryPointId,
        cloudRestoreOptions(),
      )
      await finishCloudRestore(restored)
    } catch (error) {
      showRestoreError(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageShell
      title={t('syncHub.title')}
      description={t('syncHub.description')}
      backTo="/me"
      backLabel={t('me.title')}
    >
      {window.desktop?.isDesktop && (
        <div className="mb-3">
          <SettingRow
            to="/me/settings/local-sync-server"
            emoji="🖧"
            title={t('syncHub.hostTitle')}
            hint={t('syncHub.hostHint')}
          />
        </div>
      )}

      <LocalSyncClientPanel
        key={endpointSelection
          ? `${endpointSelection.kind}:${endpointSelection.kind === 'local' ? endpointSelection.origin : ''}`
          : 'loading'}
        selection={endpointSelection}
        officialAvailable={Boolean(CLOUD_API)}
        disabled={operationBusy || endpointSelection === null}
        onActivate={activateEndpoint}
      />

      <SettingGroup label={t('cloudSync.status')}>
        <SettingCard>
          {!enabledLoaded || endpointSelection === null ? (
            <p className="text-sm text-muted">{t('localServer.loading')}</p>
          ) : !runtime ? (
            <p className="text-sm text-muted">
              {endpointSelection.kind === 'local' ? t('localServer.clientUnsupported') : t('cloudSync.endpointUnavailable')}
            </p>
          ) : (
            <>
              <p className="text-sm text-fg">{enabled ? t('cloudSync.enabled') : t('cloudSync.disabled')}</p>
              <p className="mt-1 text-xs text-muted">{t('cloudSync.noAutomaticSync')}</p>
              <button type="button" disabled={busy || !enabledLoaded} onClick={() => void setSyncEnabled(!enabled)} className="mt-3 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                {enabled ? t('cloudSync.pause') : t('cloudSync.enable')}
              </button>
            </>
          )}
        </SettingCard>
      </SettingGroup>

      {runtime && enabled && !session && endpointSelection?.kind === 'local' && (
        <SettingGroup label={t('localServer.pairing')}>
          <SettingCard>
            <p className="text-xs text-muted">{t('localServer.clientPairingHint')}</p>
            {!pairingInputOpen ? (
              <button
                type="button"
                disabled={operationBusy}
                onClick={() => { setPairingInputOpen(true); setPairingCodeError(false) }}
                className="mt-3 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >{t('localServer.clientPairingStart')}</button>
            ) : (
              <>
                <label className="mt-3 block text-sm font-medium text-fg" htmlFor="local-sync-pairing-code">
                  {t('localServer.clientPairingCode')}
                </label>
                <input
                  id="local-sync-pairing-code"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={localPairingCode}
                  disabled={busy}
                  onChange={(event) => { setLocalPairingCode(event.target.value.replace(/\D/g, '').slice(0, 8)); setPairingCodeError(false) }}
                  className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-lg tracking-[0.2em] text-fg"
                />
                {pairingCodeError && <p role="alert" className="mt-2 text-xs text-danger">{t('localServer.clientPairingInvalid')}</p>}
                <button
                  type="button"
                  disabled={operationBusy || localPairingCode.length !== 8}
                  onClick={() => void signIn()}
                  className="mt-3 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >{t('localServer.clientPair')}</button>
              </>
            )}
          </SettingCard>
        </SettingGroup>
      )}

      {runtime && enabled && !session && endpointSelection?.kind !== 'local' && (
        <SettingGroup label={t('cloudSync.signIn')}>
          <SettingCard>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('cloudSync.loginChannel')}>
              <button
                type="button"
                disabled={busy || !EMAIL_OTP_ENABLED}
                aria-pressed={authChannel === 'email'}
                onClick={() => { setAuthChannel('email'); setChallenge(null); setCode('') }}
                className={`rounded-xl border px-3 py-2 text-sm disabled:opacity-50 ${authChannel === 'email' ? 'border-brand text-brand' : 'border-line text-fg'}`}
              >{t('cloudSync.email')}</button>
              <button
                type="button"
                disabled={busy || !PHONE_OTP_ENABLED}
                aria-pressed={authChannel === 'phone'}
                onClick={() => { setAuthChannel('phone'); setChallenge(null); setCode('') }}
                className={`rounded-xl border px-3 py-2 text-sm disabled:opacity-50 ${authChannel === 'phone' ? 'border-brand text-brand' : 'border-line text-fg'}`}
              >{t('cloudSync.phoneMethod')}</button>
            </div>
            {!PHONE_OTP_ENABLED && <p className="mt-2 text-xs text-muted">{t('cloudSync.phoneUnavailable')}</p>}
            {!EMAIL_OTP_ENABLED && !PHONE_OTP_ENABLED && <p className="mt-2 text-xs text-muted">{t('cloudSync.noOtpChannels')}</p>}
            <label className="mt-3 block text-sm font-medium text-fg" htmlFor="cloud-identity">
              {t(authChannel === 'email' ? 'cloudSync.emailAddress' : 'cloudSync.phone')}
            </label>
            <input
              id="cloud-identity"
              type={authChannel === 'email' ? 'email' : 'tel'}
              inputMode={authChannel === 'email' ? 'email' : 'tel'}
              autoComplete={authChannel === 'email' ? 'email' : 'tel'}
              value={identifier}
              disabled={busy}
              onChange={(event) => { setIdentifier(event.target.value); setChallenge(null); setCode('') }}
              placeholder={authChannel === 'email' ? 'you@example.com' : '+8613800138000'}
              className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
            />
            {challenge && <>
              <p className="mt-3 text-xs text-muted">{t(challenge.delivery === 'local-mock' ? 'cloudSync.mockOtp' : 'cloudSync.emailOtpSent')}</p>
              {challenge.debugCode && <p className="mt-1 rounded-lg bg-surface-2 px-3 py-2 font-mono text-sm text-fg">{challenge.debugCode}</p>}
              <label className="mt-3 block text-sm font-medium text-fg" htmlFor="cloud-code">{t('cloudSync.code')}</label>
              <input id="cloud-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg" />
            </>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy || !identifier.trim() || (authChannel === 'email' ? !EMAIL_OTP_ENABLED : !PHONE_OTP_ENABLED)} onClick={() => void requestCode()} className="rounded-xl border border-line px-4 py-2 text-sm text-fg disabled:opacity-50">{t('cloudSync.requestCode')}</button>
              {challenge && <button type="button" disabled={busy || code.length !== 6} onClick={() => void signIn()} className="rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{t('cloudSync.signIn')}</button>}
            </div>
          </SettingCard>
        </SettingGroup>
      )}

      {session && devices && (
        <>
          <SettingGroup label={t('cloudSync.account')}>
            <SettingCard>
              <p className="text-sm text-fg">{session.deviceName} · {session.deviceId === devices.primaryDeviceId ? t('cloudSync.primary') : t('cloudSync.secondary')}</p>
              <p className="mt-2 text-xs text-muted">{t('cloudSync.revision')}: {devices.revision}</p>
              {endpointSelection?.kind !== 'local' && <div className="mt-3 border-t border-line pt-2">
                <p className="mb-1 text-xs text-muted">{t('cloudSync.accountIdentities')}</p>
                {identities.length === 0 ? <p className="text-xs text-muted">{t('cloudSync.noBoundIdentity')}</p> : identities.map((identity) => (
                  <div key={identity.channel} className="flex items-center gap-2 py-1 text-xs">
                    <span className="flex-1 text-fg">{t(identity.channel === 'email' ? 'cloudSync.email' : 'cloudSync.phoneMethod')}</span>
                    {identity.isPrimary && <span className="text-muted">{t('cloudSync.identityPrimary')}</span>}
                  </div>
                ))}
                {!linkChannel && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!identities.some(({ channel }) => channel === 'email') && (
                      <button type="button" disabled={!EMAIL_OTP_ENABLED || operationBusy} onClick={() => { setLinkChannel('email'); setLinkChallenge(null) }} className="rounded-lg border border-line px-3 py-1.5 text-xs text-fg disabled:opacity-50">
                        {t('cloudSync.bindEmail')}
                      </button>
                    )}
                    {!identities.some(({ channel }) => channel === 'phone') && (
                      <button type="button" disabled={!PHONE_OTP_ENABLED || operationBusy} onClick={() => { setLinkChannel('phone'); setLinkChallenge(null) }} className="rounded-lg border border-line px-3 py-1.5 text-xs text-fg disabled:opacity-50">
                        {t('cloudSync.bindPhone')}
                      </button>
                    )}
                  </div>
                )}
                {linkChannel && (
                  <div className="mt-3 rounded-xl border border-line bg-surface-2 p-3">
                    <label className="block text-xs font-medium text-fg" htmlFor="cloud-link-identity">
                      {t(linkChannel === 'email' ? 'cloudSync.linkEmailAddress' : 'cloudSync.linkPhoneNumber')}
                    </label>
                    <input
                      id="cloud-link-identity"
                      type={linkChannel === 'email' ? 'email' : 'tel'}
                      autoComplete={linkChannel === 'email' ? 'email' : 'tel'}
                      value={linkIdentifier}
                      disabled={busy}
                      onChange={(event) => { setLinkIdentifier(event.target.value); setLinkChallenge(null); setLinkCode('') }}
                      placeholder={linkChannel === 'email' ? 'you@example.com' : '+8613800138000'}
                      className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
                    />
                    {linkChallenge && <>
                      <p className="mt-2 text-xs text-muted">{t(linkChallenge.delivery === 'local-mock' ? 'cloudSync.mockOtp' : 'cloudSync.emailOtpSent')}</p>
                      {linkChallenge.debugCode && <p className="mt-1 rounded-lg bg-surface px-3 py-2 font-mono text-sm text-fg">{linkChallenge.debugCode}</p>}
                      <label className="mt-2 block text-xs font-medium text-fg" htmlFor="cloud-link-code">{t('cloudSync.code')}</label>
                      <input id="cloud-link-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={linkCode} onChange={(event) => setLinkCode(event.target.value.replace(/\D/g, ''))} className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg" />
                    </>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={busy || !linkIdentifier.trim()} onClick={() => void requestIdentityLinkCode()} className="rounded-lg border border-line px-3 py-1.5 text-xs text-fg disabled:opacity-50">{t('cloudSync.requestCode')}</button>
                      {linkChallenge && <button type="button" disabled={busy || linkCode.length !== 6} onClick={() => void verifyIdentityLink()} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">{t('cloudSync.linkIdentity')}</button>}
                      <button type="button" disabled={busy} onClick={cancelIdentityLink} className="rounded-lg border border-line px-3 py-1.5 text-xs text-fg disabled:opacity-50">{t('common.cancel')}</button>
                    </div>
                  </div>
                )}
                {!PHONE_OTP_ENABLED && !identities.some(({ channel }) => channel === 'phone') && <p className="mt-2 text-xs text-muted">{t('cloudSync.phoneUnavailable')}</p>}
              </div>}
              {autoSyncStatus !== 'idle' && (
                <p className="mt-2 text-xs text-muted" role="status" aria-live="polite">
                  {autoSyncStatus === 'working' ? t('cloudSync.autoSyncRunning')
                    : autoSyncStatus === 'synced' ? t('cloudSync.autoSyncDone')
                      : autoSyncStatus === 'baseline' ? t('cloudSync.autoSyncBaseline')
                        : autoSyncStatus === 'branch' ? t('cloudSync.autoSyncBranch')
                          : autoSyncStatus === 'not-primary' ? t('cloudSync.autoSyncNotPrimary')
                            : t('cloudSync.errorGeneral')}
                </p>
              )}
              <div className="mt-3 border-t border-line pt-2">
                <p className="mb-1 text-xs text-muted">{t('cloudSync.devices')}</p>
                {devices.devices.map((device) => (
                  <div key={device.deviceId} className="flex flex-wrap items-center gap-x-2 py-1.5 text-xs">
                    <span className="min-w-0 flex-1 text-fg">{device.deviceName}</span>
                    <span className="text-muted">{device.isPrimary ? t('cloudSync.primary') : t('cloudSync.secondary')}</span>
                    {device.revokedAt !== null && <span className="text-danger">{t('cloudSync.deviceRevoked')}</span>}
                    <span className="w-full text-muted">{formatTime(device.lastSeenAt, locale)}</span>
                    {device.deviceId !== session.deviceId && !device.isPrimary && device.revokedAt === null && (
                      <button
                        type="button"
                        disabled={operationBusy}
                        aria-label={t('cloudSync.revokeDeviceFor', { name: device.deviceName })}
                        onClick={() => setPendingRevoke(device)}
                        className="rounded-lg border border-danger px-2 py-1 text-danger disabled:opacity-50"
                      >{t('cloudSync.revokeDevice')}</button>
                    )}
                  </div>
                ))}
              </div>
              <button type="button" disabled={operationBusy} onClick={() => void signOut()} className="mt-3 rounded-xl border border-line px-4 py-2 text-sm text-fg disabled:opacity-50">{t('cloudSync.signOut')}</button>
            </SettingCard>
          </SettingGroup>

          {devices.primaryDeviceId !== session.deviceId && (
            <SettingGroup label={t('cloudSync.secondary')}>
              <SettingCard>
                <p className="text-xs text-muted">{t('cloudSync.replicaExplain')}</p>
                {replicaWorking && <p className="mt-2 text-xs text-brand" role="status" aria-live="polite">{t('cloudSync.replicaRunning')}</p>}
                {replicaConflicts.length > 0 ? (
                  <>
                    <p className="mt-3 text-sm text-fg">{t('cloudSync.replicaConflicts')}</p>
                    <p className="mt-1 text-xs text-muted">{t('cloudSync.replicaChoiceCount', {
                      selected: replicaConflicts.filter(({ key }) => replicaChoices[key]).length,
                      total: replicaConflicts.length,
                    })}</p>
                    <div className="mt-3 space-y-3">
                      {replicaConflicts.map((conflict) => (
                        <article key={conflict.key} className="rounded-xl border border-line bg-surface-2 p-3">
                          <p className="break-all text-xs font-medium text-fg">{conflict.key}</p>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {([
                              ['local', conflict.local, 'cloudSync.replicaLocalVersion', 'data.conflictKeepLocal'],
                              ['remote', conflict.remote, 'cloudSync.replicaCloudVersion', 'cloudSync.replicaKeepCloud'],
                            ] as const).map(([choice, change, versionLabel, buttonLabel]) => (
                              <div key={choice} className="min-w-0 rounded-lg border border-line bg-surface p-3">
                                <p className="text-xs font-medium text-fg">{t(versionLabel)}</p>
                                <p className="mt-1 text-[11px] text-muted">{t('cloudSync.replicaChangedAt', { date: formatTime(change.changedAt, locale) })}</p>
                                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words text-xs text-fg">{conflictValue(change, t)}</pre>
                                <button
                                  type="button"
                                  disabled={operationBusy}
                                  aria-pressed={replicaChoices[conflict.key] === choice}
                                  onClick={() => {
                                    setReplicaChoices((previous) => ({ ...previous, [conflict.key]: choice }))
                                    setReplicaChoiceVersions((previous) => ({
                                      ...previous,
                                      [conflict.key]: {
                                        localChangeId: conflict.local.changeId,
                                        remoteChangeId: conflict.remote.changeId,
                                      },
                                    }))
                                  }}
                                  className={`mt-2 rounded-lg border px-3 py-1.5 text-xs disabled:opacity-50 ${replicaChoices[conflict.key] === choice ? 'border-brand text-brand' : 'border-line text-fg'}`}
                                >{t(buttonLabel)}</button>
                              </div>
                            ))}
                          </div>
                        </article>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={busy || replicaConflicts.some(({ key }) => !replicaChoices[key])}
                      onClick={() => void syncReplica()}
                      className="mt-3 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                    >{t('cloudSync.replicaContinue')}</button>
                  </>
                ) : replicaMode ? (
                  <button type="button" disabled={operationBusy} onClick={() => void syncReplica()} className="mt-3 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                    {t('cloudSync.replicaContinue')}
                  </button>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={operationBusy} onClick={() => void syncReplica('replica')} className="rounded-xl border border-line px-4 py-2 text-sm text-fg disabled:opacity-50">
                      {t('cloudSync.replicaSync')}
                    </button>
                    <button type="button" disabled={operationBusy} onClick={() => void syncReplica('promote')} className="rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                      {t('cloudSync.replicaPromote')}
                    </button>
                  </div>
                )}
              </SettingCard>
            </SettingGroup>
          )}

          <SettingGroup label={t('cloudSync.upload')}>
            <SettingCard>
              <p className="text-xs text-muted">{t('cloudSync.uploadDisclosure')}</p>
              {busy && <p className="mt-2 text-xs text-brand" role="status">{t('cloudSync.working')}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={busy || devices.primaryDeviceId !== session.deviceId} onClick={() => setPendingUpload('instant')} className="rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{t('cloudSync.uploadInstant')}</button>
                <button type="button" disabled={busy || devices.primaryDeviceId !== session.deviceId} onClick={() => setPendingUpload('manual')} className="rounded-xl border border-line px-4 py-2 text-sm text-fg disabled:opacity-50">{t('cloudSync.uploadManual')}</button>
                <button type="button" disabled={operationBusy} onClick={() => { setBusy(true); void refresh().catch((error) => showToast({ message: t('cloudSync.error', { detail: errorCode(error, t) }) })).finally(() => setBusy(false)) }} className="rounded-xl border border-line px-4 py-2 text-sm text-fg disabled:opacity-50">{t('cloudSync.refresh')}</button>
              </div>
            </SettingCard>
          </SettingGroup>

          <SettingGroup label={t('cloudSync.snapshots')}>
            <SettingCard>
              <p className="mb-2 text-xs text-muted">{t('cloudSync.downloadHint')}</p>
              {recoveryPoints.map((point) => (
                <div key={point.recoveryPointId} className="flex flex-wrap items-center gap-2 border-b border-line py-3 last:border-0">
                  <span className="min-w-0 flex-1 text-sm text-fg">{recoveryPointLabel(point, locale, t)} · {formatTime(point.capturedAt, locale)}</span>
                  <button type="button" disabled={operationBusy} onClick={() => void downloadRecoveryPoint(point.recoveryPointId)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-fg disabled:opacity-50">{t('cloudSync.download')}</button>
                  <button type="button" disabled={operationBusy} onClick={() => setPendingRestore({ kind: 'recoveryPoint', recoveryPointId: point.recoveryPointId })} className="rounded-lg border border-danger px-3 py-1.5 text-xs text-danger disabled:opacity-50">{t('cloudSync.restore')}</button>
                </div>
              ))}
              {snapshots.length === 0 && recoveryPoints.length === 0 ? <p className="text-sm text-muted">{t('cloudSync.emptySnapshots')}</p> : snapshots.map((snapshot) => (
                <div key={snapshot.snapshotId} className="flex flex-wrap items-center gap-2 border-b border-line py-3 last:border-0">
                  <span className="min-w-0 flex-1 text-sm text-fg">{t(SLOT_LABELS[snapshot.slot])} · {formatTime(snapshot.completedAt, locale)}</span>
                  <button type="button" disabled={operationBusy} onClick={() => void download(snapshot.snapshotId)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-fg disabled:opacity-50">{t('cloudSync.download')}</button>
                  <button type="button" disabled={operationBusy} onClick={() => setPendingRestore({ kind: 'snapshot', snapshotId: snapshot.snapshotId, fromTrash: false })} className="rounded-lg border border-danger px-3 py-1.5 text-xs text-danger disabled:opacity-50">{t('cloudSync.restore')}</button>
                </div>
              ))}
            </SettingCard>
          </SettingGroup>

          <SettingGroup label={t('cloudSync.trash')}>
            <SettingCard>
              {trash.length === 0 ? <p className="text-sm text-muted">{t('cloudSync.emptySnapshots')}</p> : trash.map((snapshot) => (
                <div key={snapshot.snapshotId} className="flex flex-wrap items-center gap-2 border-b border-line py-3 last:border-0">
                  <span className="min-w-0 flex-1 text-sm text-fg">{t(SLOT_LABELS[snapshot.slot])} · {t('cloudSync.expires', { date: formatTime(snapshot.expiresAt, locale) })}</span>
                  <button type="button" disabled={operationBusy} onClick={() => void downloadFromTrash(snapshot.snapshotId)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-fg disabled:opacity-50">{t('cloudSync.download')}</button>
                  <button type="button" disabled={operationBusy} onClick={() => setPendingRestore({ kind: 'snapshot', snapshotId: snapshot.snapshotId, fromTrash: true })} className="rounded-lg border border-danger px-3 py-1.5 text-xs text-danger disabled:opacity-50">{t('cloudSync.restore')}</button>
                </div>
              ))}
            </SettingCard>
          </SettingGroup>
        </>
      )}

      {pendingUpload && (
        <ConfirmDialog
          title={t('cloudSync.confirmUploadTitle')}
          description={t('cloudSync.confirmUploadBody')}
          confirmLabel={busy ? t('cloudSync.working') : t('cloudSync.confirmUpload')}
          tone="warn"
          onConfirm={() => { const slot = pendingUpload; setPendingUpload(null); void upload(slot) }}
          onCancel={() => setPendingUpload(null)}
        />
      )}
      {pendingRevoke && (
        <ConfirmDialog
          title={t('cloudSync.revokeDeviceTitle')}
          description={t('cloudSync.revokeDeviceBody', { name: pendingRevoke.deviceName })}
          confirmLabel={busy ? t('cloudSync.working') : t('cloudSync.revokeDeviceConfirm')}
          tone="danger"
          onConfirm={() => void revokeCloudDevice(pendingRevoke)}
          onCancel={() => setPendingRevoke(null)}
        />
      )}
      {pendingRestore && (
        <ConfirmDialog
          title={t('cloudSync.restoreConfirmTitle')}
          description={t('cloudSync.restoreConfirmBody')}
          confirmLabel={t('cloudSync.restore')}
          tone="warn"
          onConfirm={() => {
            setBusy(true)
            if (pendingRestore.kind === 'recoveryPoint') void restoreRecoveryPoint(pendingRestore.recoveryPointId)
            else void restoreSnapshot(pendingRestore.snapshotId, pendingRestore.fromTrash)
          }}
          onCancel={() => setPendingRestore(null)}
        />
      )}
      {snapshotConfirmation && (
        <ConfirmDialog
          title={t('cloudSync.snapshotSavedTitle')}
          description={t(snapshotConfirmationKind === 'replica' ? 'cloudSync.replicaSnapshotSavedBody' : 'cloudSync.snapshotSavedBody', { name: snapshotConfirmation })}
          confirmLabel={t(snapshotConfirmationKind === 'replica' ? 'cloudSync.replicaSnapshotSavedConfirm' : 'cloudSync.snapshotSavedConfirm')}
          tone="warn"
          onConfirm={() => finishSnapshotConfirmation(true)}
          onCancel={() => finishSnapshotConfirmation(false)}
        />
      )}
    </PageShell>
  )
}
