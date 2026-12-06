import { createContext, useContext } from 'react'
import type { CloudSyncAutoSyncStatus } from './cloudSyncAutoSyncTypes'

const StatusContext = createContext<CloudSyncAutoSyncStatus>('idle')

export function useCloudSyncAutoSyncStatus() {
  return useContext(StatusContext)
}

export const CloudSyncAutoSyncStatusContext = StatusContext

/** Notify the app-level scheduler after changing the local cloud-sync switch or account session. */
export function notifyCloudSyncStateChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('starburst:cloud-sync-state', { detail: { settings: true } }))
}

export function notifyCloudSyncSessionChanged(session: { accountId: string; deviceId: string } | null) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('starburst:cloud-sync-state', { detail: { session } }))
}

/** Let the scheduler stand down while a settings action uploads, restores, or changes the primary. */
export function notifyCloudSyncUiBusy(busy: boolean) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('starburst:cloud-sync-state', { detail: { busy } }))
}
