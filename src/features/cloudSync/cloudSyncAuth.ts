import {
  CloudSyncClientError,
  createCloudSyncClient,
  normalizeCloudSyncServiceOrigin,
} from './cloudSyncClient'
import type {
  CloudSyncDeviceIdentity,
  CloudSyncIdentityChannel,
  CloudSyncLogin,
  CloudSyncSession,
  OtpChallenge,
} from './cloudSyncClient'
import { getCloudSessionCredentialStore } from './cloudSessionCredentials'
import type { CloudSessionCredentialStore } from './cloudSessionCredentials'

type CloudSyncClient = ReturnType<typeof createCloudSyncClient>

export type CloudSyncAuthClient = Pick<
  CloudSyncClient,
  'requestOtp' | 'verifyOtp' | 'verifyLocalPairing' | 'getSession' | 'logout'
>

export type CloudSyncLoginSummary = Omit<CloudSyncLogin, 'accessToken'>

export interface CloudSyncAuthController {
  requestOtp: (channel: CloudSyncIdentityChannel, identifier: string) => Promise<OtpChallenge>
  verifyOtp: (
    channel: CloudSyncIdentityChannel,
    identifier: string,
    challengeId: string,
    code: string,
    device: CloudSyncDeviceIdentity,
  ) => Promise<CloudSyncLoginSummary>
  verifyLocalPairing: (pairingCode: string, device: CloudSyncDeviceIdentity) => Promise<CloudSyncLoginSummary>
  resumeSession: () => Promise<CloudSyncSession | null>
  logout: () => Promise<{ remoteRevoked: boolean }>
  currentSession: () => CloudSyncSession | CloudSyncLoginSummary | null
}

export function createCloudSyncAuthController(options: {
  client: CloudSyncAuthClient
  credentials: CloudSessionCredentialStore
}): CloudSyncAuthController {
  let session: CloudSyncSession | CloudSyncLoginSummary | null = null

  async function saveVerifiedLogin(login: CloudSyncLogin, device: CloudSyncDeviceIdentity) {
    if (login.deviceId !== device.deviceId) {
      throw new CloudSyncClientError('device_identity_mismatch')
    }
    await options.credentials.setAccessToken(login.accessToken)
    const summary: CloudSyncLoginSummary = {
      accountId: login.accountId,
      deviceId: login.deviceId,
      expiresAt: login.expiresAt,
      deviceName: login.deviceName,
      platform: login.platform,
    }
    session = summary
    return summary
  }

  return {
    requestOtp(channel, identifier) {
      return options.client.requestOtp(channel, identifier)
    },
    async verifyOtp(channel, identifier, challengeId, code, device) {
      const login = await options.client.verifyOtp(channel, identifier, challengeId, code, device)
      return saveVerifiedLogin(login, device)
    },
    async verifyLocalPairing(pairingCode, device) {
      const login = await options.client.verifyLocalPairing(pairingCode, device)
      return saveVerifiedLogin(login, device)
    },
    async resumeSession() {
      const accessToken = await options.credentials.getAccessToken()
      if (!accessToken) {
        session = null
        return null
      }

      try {
        session = await options.client.getSession()
        return session
      } catch (error) {
        if (error instanceof CloudSyncClientError && error.status === 401) {
          await options.credentials.clearAccessToken()
          session = null
          return null
        }
        throw error
      }
    },
    async logout() {
      let remoteRevoked = true
      try {
        if (await options.credentials.getAccessToken()) await options.client.logout()
      } catch {
        remoteRevoked = false
      } finally {
        await options.credentials.clearAccessToken()
        session = null
      }
      return { remoteRevoked }
    },
    currentSession() {
      return session
    },
  }
}

export function createCloudSyncRuntime(options: {
  baseUrl: string
  legacyCredentialOrigin?: string
  credentials?: CloudSessionCredentialStore
  localPairingEnabled?: boolean
  fetchImpl?: typeof fetch
}) {
  const serviceOrigin = normalizeCloudSyncServiceOrigin(options.baseUrl)
  const legacyOrigin = options.legacyCredentialOrigin
    ? normalizeCloudSyncServiceOrigin(options.legacyCredentialOrigin)
    : undefined
  const credentials = options.credentials ?? getCloudSessionCredentialStore(serviceOrigin, legacyOrigin)
  const client = createCloudSyncClient({
    baseUrl: options.baseUrl,
    getAccessToken: () => credentials.getAccessToken(),
    ...(options.localPairingEnabled ? { localPairingEnabled: true } : {}),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  })

  return {
    client,
    credentials,
    stateNamespace: options.localPairingEnabled ? serviceOrigin : null,
    auth: createCloudSyncAuthController({ client, credentials }),
  }
}
