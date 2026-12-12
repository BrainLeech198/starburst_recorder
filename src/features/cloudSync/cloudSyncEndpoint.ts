import { Capacitor } from '@capacitor/core'
import { createCloudSyncRuntime } from './cloudSyncAuth'
import { normalizeLocalPairingServiceOrigin } from './cloudSyncClient'
import type { CloudSyncStateStore } from './cloudSnapshotCheckpoint'
import { createAndroidLocalServerFetch, createDesktopLocalServerFetch } from '@/platform/localServerHttp'

export const CLOUD_SYNC_ENDPOINT_KEY = 'cloud-sync-active-endpoint-v1'

export type CloudSyncEndpointSelection =
  | { kind: 'official' }
  | { kind: 'local'; origin: string }

const OFFICIAL_ENDPOINT: CloudSyncEndpointSelection = { kind: 'official' }

/** The target is local device configuration; it is not part of user records or backup ZIPs. */
export async function loadCloudSyncEndpointSelection(
  state: Pick<CloudSyncStateStore, 'getCloudSyncState'>,
): Promise<CloudSyncEndpointSelection> {
  const raw = await state.getCloudSyncState(CLOUD_SYNC_ENDPOINT_KEY)
  if (!raw || raw === 'official') return OFFICIAL_ENDPOINT
  try {
    const value = JSON.parse(raw) as Record<string, unknown>
    if (value.kind !== 'local' || typeof value.origin !== 'string') return OFFICIAL_ENDPOINT
    return { kind: 'local', origin: normalizeLocalPairingServiceOrigin(value.origin) }
  } catch {
    return OFFICIAL_ENDPOINT
  }
}

export async function saveCloudSyncEndpointSelection(
  state: Pick<CloudSyncStateStore, 'setCloudSyncState'>,
  selection: CloudSyncEndpointSelection,
) {
  const value = selection.kind === 'local'
    ? { kind: 'local', origin: normalizeLocalPairingServiceOrigin(selection.origin) }
    : OFFICIAL_ENDPOINT
  await state.setCloudSyncState(CLOUD_SYNC_ENDPOINT_KEY, JSON.stringify(value))
}

/** Local TLS is enabled only through Android's origin-pinned native channel. */
export function createCloudSyncEndpointRuntime(
  selection: CloudSyncEndpointSelection,
  officialApi: string,
) {
  if (selection.kind === 'official') {
    const baseUrl = officialApi.trim()
    return baseUrl ? createCloudSyncRuntime({ baseUrl, legacyCredentialOrigin: baseUrl }) : null
  }
  const fetchImpl = window.desktop?.isDesktop
    ? createDesktopLocalServerFetch()
    : Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
      ? createAndroidLocalServerFetch()
      : null
  if (!fetchImpl) return null
  const origin = normalizeLocalPairingServiceOrigin(selection.origin)
  return createCloudSyncRuntime({
    baseUrl: origin,
    localPairingEnabled: true,
    fetchImpl,
  })
}
