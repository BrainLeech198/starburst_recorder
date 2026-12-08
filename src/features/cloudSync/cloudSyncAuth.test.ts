import { describe, expect, it, vi } from 'vitest'
import {
  CloudSyncClientError,
} from './cloudSyncClient'
import type {
  CloudSyncDeviceIdentity,
  CloudSyncLogin,
  CloudSyncSession,
} from './cloudSyncClient'
import { createCloudSyncAuthController, createCloudSyncRuntime, type CloudSyncAuthClient } from './cloudSyncAuth'
import { createMemoryCloudSessionCredentialStore } from './cloudSessionCredentials'

const device: CloudSyncDeviceIdentity = {
  deviceId: '00000000-0000-4000-8000-000000000003',
  deviceName: 'Test phone',
  platform: 'android',
}

function login(overrides: Partial<CloudSyncLogin> = {}): CloudSyncLogin {
  return {
    accountId: '00000000-0000-4000-8000-000000000002',
    deviceId: device.deviceId,
    accessToken: 'synthetic-session-token-1234567890',
    expiresAt: 200,
    deviceName: device.deviceName,
    platform: device.platform,
    ...overrides,
  }
}

function session(overrides: Partial<CloudSyncSession> = {}): CloudSyncSession {
  return {
    accountId: '00000000-0000-4000-8000-000000000002',
    deviceId: device.deviceId,
    expiresAt: 200,
    deviceName: device.deviceName,
    platform: device.platform,
    ...overrides,
  }
}

function client(overrides: Partial<CloudSyncAuthClient> = {}): CloudSyncAuthClient {
  return {
    async requestOtp() {
      return {
        challengeId: '00000000-0000-4000-8000-000000000004',
        expiresAt: 200,
        resendAfterSeconds: 60,
        delivery: 'local-mock',
        channel: 'email',
      }
    },
    async verifyOtp() {
      return login()
    },
    async verifyLocalPairing() {
      return login()
    },
    async getSession() {
      return session()
    },
    async logout() {},
    ...overrides,
  }
}

describe('cloud sync auth controller', () => {
  it('exposes a local endpoint namespace without changing the official server namespace', () => {
    const local = createCloudSyncRuntime({
      baseUrl: 'https://192.168.1.20:48375',
      localPairingEnabled: true,
      credentials: createMemoryCloudSessionCredentialStore(),
    })
    const official = createCloudSyncRuntime({
      baseUrl: 'https://cloud.example.test',
      credentials: createMemoryCloudSessionCredentialStore(),
    })

    expect(local.stateNamespace).toBe('https://192.168.1.20:48375')
    expect(official.stateNamespace).toBeNull()
  })

  it('saves a verified token securely and returns only a non-secret summary', async () => {
    const credentials = createMemoryCloudSessionCredentialStore()
    const verifyOtp = vi.fn(async () => login())
    const auth = createCloudSyncAuthController({ client: client({ verifyOtp }), credentials })

    const result = await auth.verifyOtp('email', 'user@example.com', 'challenge', '123456', device)

    expect(await credentials.getAccessToken()).toBe('synthetic-session-token-1234567890')
    expect(result).toEqual({
      accountId: '00000000-0000-4000-8000-000000000002',
      deviceId: device.deviceId,
      expiresAt: 200,
      deviceName: device.deviceName,
      platform: 'android',
    })
    expect('accessToken' in result).toBe(false)
    expect(auth.currentSession()).toEqual(result)
  })

  it('saves a local pairing token through the same service-scoped credential store', async () => {
    const credentials = createMemoryCloudSessionCredentialStore()
    const verifyLocalPairing = vi.fn(async () => login())
    const auth = createCloudSyncAuthController({ client: client({ verifyLocalPairing }), credentials })

    const result = await auth.verifyLocalPairing('01234567', device)

    expect(verifyLocalPairing).toHaveBeenCalledWith('01234567', device)
    expect(await credentials.getAccessToken()).toBe('synthetic-session-token-1234567890')
    expect(result).toEqual({
      accountId: '00000000-0000-4000-8000-000000000002',
      deviceId: device.deviceId,
      expiresAt: 200,
      deviceName: device.deviceName,
      platform: 'android',
    })
    expect('accessToken' in result).toBe(false)
    expect(auth.currentSession()).toEqual(result)
  })

  it('rejects a login response for a different device before saving its token', async () => {
    const credentials = createMemoryCloudSessionCredentialStore()
    const auth = createCloudSyncAuthController({
      client: client({ verifyOtp: async () => login({ deviceId: '00000000-0000-4000-8000-000000000099' }) }),
      credentials,
    })

    await expect(auth.verifyOtp('email', 'user@example.com', 'challenge', '123456', device))
      .rejects.toMatchObject({ code: 'device_identity_mismatch' })
    expect(await credentials.getAccessToken()).toBeNull()
    expect(auth.currentSession()).toBeNull()
  })

  it('restores a stored session and keeps the token when the server is unreachable', async () => {
    const credentials = createMemoryCloudSessionCredentialStore()
    await credentials.setAccessToken('synthetic-session-token-1234567890')
    const getSession = vi.fn(async () => session())
    const auth = createCloudSyncAuthController({ client: client({ getSession }), credentials })

    expect(await auth.resumeSession()).toEqual(session())
    expect(getSession).toHaveBeenCalledOnce()

    const offlineAuth = createCloudSyncAuthController({
      client: client({ getSession: async () => { throw new CloudSyncClientError('network_unavailable') } }),
      credentials,
    })
    await expect(offlineAuth.resumeSession()).rejects.toMatchObject({ code: 'network_unavailable' })
    expect(await credentials.getAccessToken()).toBe('synthetic-session-token-1234567890')
  })

  it('clears a token only when the server explicitly rejects the session', async () => {
    const credentials = createMemoryCloudSessionCredentialStore()
    await credentials.setAccessToken('synthetic-session-token-1234567890')
    const auth = createCloudSyncAuthController({
      client: client({ getSession: async () => { throw new CloudSyncClientError('expired', 401) } }),
      credentials,
    })

    expect(await auth.resumeSession()).toBeNull()
    expect(await credentials.getAccessToken()).toBeNull()
  })

  it('clears the local token on logout even when remote revocation fails', async () => {
    const credentials = createMemoryCloudSessionCredentialStore()
    await credentials.setAccessToken('synthetic-session-token-1234567890')
    const logout = vi.fn(async () => { throw new CloudSyncClientError('network_unavailable') })
    const auth = createCloudSyncAuthController({ client: client({ logout }), credentials })

    expect(await auth.logout()).toEqual({ remoteRevoked: false })
    expect(await credentials.getAccessToken()).toBeNull()
    expect(auth.currentSession()).toBeNull()
  })

  it('does not send a remote logout when no local session exists', async () => {
    const logout = vi.fn(async () => {})
    const auth = createCloudSyncAuthController({ client: client({ logout }), credentials: createMemoryCloudSessionCredentialStore() })

    expect(await auth.logout()).toEqual({ remoteRevoked: true })
    expect(logout).not.toHaveBeenCalled()
  })
})
