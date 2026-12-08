import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { store } from '@/core/db'
import { subscribeChanges } from '@/core/db/changes'
import { acknowledgeCloudSyncChange, readCloudSyncPendingChanges } from './cloudSyncOutbox'
import { createCloudSyncStateNamespace } from './cloudSyncStateNamespace'
import { createCloudSyncEndpointRuntime, loadCloudSyncEndpointSelection } from './cloudSyncEndpoint'
import type { CloudSyncEndpointSelection } from './cloudSyncEndpoint'
import { getCloudSyncDeviceId } from './cloudSyncDevice'
import { pushCloudSyncPendingChanges } from './cloudSyncPush'
import { createCloudSnapshotCheckpointStore } from './cloudSnapshotCheckpoint'
import { CloudSyncAutoSyncStatusContext } from './cloudSyncAutoSyncContext'
import type { CloudSyncAutoSyncStatus } from './cloudSyncAutoSyncTypes'

const ENABLED_KEY = 'cloud-sync-enabled-v1'
const CLOUD_API = ((import.meta.env.VITE_CLOUD_SYNC_API as string | undefined) ?? '').trim()
const STATE_EVENT = 'starburst:cloud-sync-state'
let cloudAutoSyncRunning = false

export default function CloudSyncAutoSyncProvider({ children }: { children: ReactNode }) {
  const [endpointSelection, setEndpointSelection] = useState<CloudSyncEndpointSelection | null>(null)
  const runtime = useMemo(() => endpointSelection
    ? createCloudSyncEndpointRuntime(endpointSelection, CLOUD_API)
    : null, [endpointSelection])
  const syncState = useMemo(() => createCloudSyncStateNamespace(store, runtime?.stateNamespace), [runtime])
  const [enabled, setEnabled] = useState(false)
  const [session, setSession] = useState<{ accountId: string; deviceId: string } | null>(null)
  const [uiBusy, setUiBusy] = useState(false)
  const [status, setStatus] = useState<CloudSyncAutoSyncStatus>('idle')
  const deviceMatches = useMemo(() => {
    if (!session) return true
    try { return getCloudSyncDeviceId() === session.deviceId } catch { return false }
  }, [session])

  useEffect(() => {
    let active = true
    const readSettings = async () => {
      try {
        const [value, selection] = await Promise.all([
          store.getCloudSyncState(ENABLED_KEY),
          loadCloudSyncEndpointSelection(store),
        ])
        if (active) {
          setEnabled(value === 'true')
          setEndpointSelection(selection)
        }
      } catch {
        if (active) {
          setEnabled(false)
          setEndpointSelection({ kind: 'official' })
        }
      }
    }
    const onStateChange = (event: Event) => {
      const detail = (event as CustomEvent<{
        busy?: boolean
        settings?: boolean
        session?: { accountId: string; deviceId: string } | null
      }>).detail
      if (typeof detail?.busy === 'boolean') setUiBusy(detail.busy)
      if (detail?.settings) void readSettings()
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'session')) setSession(detail.session ?? null)
    }
    void readSettings()
    window.addEventListener(STATE_EVENT, onStateChange)
    return () => {
      active = false
      window.removeEventListener(STATE_EVENT, onStateChange)
    }
  }, [])

  useEffect(() => {
    if (!enabled || !runtime) {
      return
    }
    let active = true
    const resume = async () => {
      try {
        const next = await runtime.auth.resumeSession()
        if (active) setSession(next ? { accountId: next.accountId, deviceId: next.deviceId } : null)
      } catch {
        if (active) setSession(null)
      }
    }
    void resume()
    return () => {
      active = false
    }
  }, [enabled, runtime])

  useEffect(() => {
    if (!enabled || !runtime || !session || uiBusy || !deviceMatches) {
      return
    }

    let active = true
    let running = false
    let debounceTimer: number | undefined
    const owner = session
    let deviceId: string
    try { deviceId = getCloudSyncDeviceId() } catch { return }
    if (deviceId !== owner.deviceId) {
      return
    }
    const checkpointStore = createCloudSnapshotCheckpointStore(
      syncState,
      `active-change-upload-v1:${encodeURIComponent(owner.accountId)}:${encodeURIComponent(owner.deviceId)}`,
    )
    const syncOnce = async () => {
        if (!active || running || cloudAutoSyncRunning || uiBusy || (typeof navigator !== 'undefined' && !navigator.onLine)) return
        cloudAutoSyncRunning = true
        running = true
        setStatus('working')
        try {
          let uploaded = false
          for (let attempt = 0; attempt < 5 && active; attempt += 1) {
            const result = await pushCloudSyncPendingChanges({
              client: runtime.client,
              owner,
              state: syncState,
              checkpoints: checkpointStore,
              pendingChanges: readCloudSyncPendingChanges,
              acknowledgeChange: acknowledgeCloudSyncChange,
            })
            if (result.status === 'not-primary') { setStatus('not-primary'); return }
            if (result.status === 'baseline-required') { setStatus('baseline'); return }
            if (result.status === 'branch-required') { setStatus('branch'); return }
            if (result.status === 'idle') { setStatus('idle'); return }
            uploaded = true
            if (!result.morePending) break
          }
          if (active) setStatus(uploaded ? 'synced' : 'idle')
        } catch {
          if (active) setStatus('error')
        } finally {
          running = false
          cloudAutoSyncRunning = false
        }
      }
    const schedule = () => {
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer)
      debounceTimer = window.setTimeout(() => { void syncOnce() }, 1200)
    }
    const unsubscribe = subscribeChanges(schedule)
    const onResume = () => { void syncOnce() }
    window.addEventListener('online', onResume)
    window.addEventListener('focus', onResume)
    const interval = window.setInterval(() => { void syncOnce() }, 30_000)
    void syncOnce()

    return () => {
      active = false
      unsubscribe()
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer)
      if (interval !== undefined) window.clearInterval(interval)
      window.removeEventListener('online', onResume)
      window.removeEventListener('focus', onResume)
    }
  }, [deviceMatches, enabled, runtime, session, syncState, uiBusy])

  const currentStatus = !enabled || !runtime || !session || uiBusy ? 'idle' : !deviceMatches ? 'error' : status
  return <CloudSyncAutoSyncStatusContext.Provider value={currentStatus}>{children}</CloudSyncAutoSyncStatusContext.Provider>
}
