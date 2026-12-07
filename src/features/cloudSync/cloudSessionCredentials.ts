import { Capacitor, registerPlugin } from '@capacitor/core'
import { desktopBridge } from '@/platform/desktop'

export type CloudCredentialPersistence = 'secure' | 'memory'

export interface CloudSessionCredentialStore {
  readonly persistence: CloudCredentialPersistence
  getAccessToken: () => Promise<string | null>
  setAccessToken: (token: string) => Promise<void>
  clearAccessToken: () => Promise<void>
}

export interface CloudCredentialBridge {
  getAccessToken: (serviceOrigin: string, legacyOrigin?: string) => Promise<string | null>
  setAccessToken: (serviceOrigin: string, token: string, legacyOrigin?: string) => Promise<void>
  clearAccessToken: (serviceOrigin: string, legacyOrigin?: string) => Promise<void>
}

interface AndroidCloudCredentialPlugin {
  getAccessToken: (options: { serviceOrigin: string; legacyOrigin?: string }) => Promise<{ accessToken: string | null }>
  setAccessToken: (options: { serviceOrigin: string; accessToken: string; legacyOrigin?: string }) => Promise<void>
  clearAccessToken: (options: { serviceOrigin: string; legacyOrigin?: string }) => Promise<void>
}

export class CloudCredentialStoreError extends Error {
  constructor(readonly code: 'invalid_token' | 'secure_storage_unavailable') {
    super(code)
    this.name = 'CloudCredentialStoreError'
  }
}

function validateToken(token: string) {
  const value = token.trim()
  if (!value || value.length > 8192 || /[\r\n]/.test(value)) {
    throw new CloudCredentialStoreError('invalid_token')
  }
  return value
}

export function createMemoryCloudSessionCredentialStore(): CloudSessionCredentialStore {
  let accessToken: string | null = null
  return {
    persistence: 'memory',
    async getAccessToken() {
      return accessToken
    },
    async setAccessToken(token) {
      accessToken = validateToken(token)
    },
    async clearAccessToken() {
      accessToken = null
    },
  }
}

export function createSecureCloudSessionCredentialStore(
  bridge: CloudCredentialBridge,
  serviceOrigin: string,
  legacyOrigin?: string,
): CloudSessionCredentialStore {
  return {
    persistence: 'secure',
    getAccessToken: () => bridge.getAccessToken(serviceOrigin, legacyOrigin),
    async setAccessToken(token) {
      await bridge.setAccessToken(serviceOrigin, validateToken(token), legacyOrigin)
    },
    clearAccessToken: () => bridge.clearAccessToken(serviceOrigin, legacyOrigin),
  }
}

const androidPlugin = registerPlugin<AndroidCloudCredentialPlugin>('CloudCredential')
const resolvedStores = new Map<string, CloudSessionCredentialStore>()

const unavailableStore: CloudSessionCredentialStore = {
  persistence: 'secure',
  async getAccessToken() {
    throw new CloudCredentialStoreError('secure_storage_unavailable')
  },
  async setAccessToken() {
    throw new CloudCredentialStoreError('secure_storage_unavailable')
  },
  async clearAccessToken() {
    throw new CloudCredentialStoreError('secure_storage_unavailable')
  },
}

export function getCloudSessionCredentialStore(
  serviceOrigin: string,
  legacyOrigin?: string,
): CloudSessionCredentialStore {
  const existing = resolvedStores.get(serviceOrigin)
  if (existing) return existing

  let resolvedStore: CloudSessionCredentialStore
  if (desktopBridge()?.isDesktop) {
    const desktop = desktopBridge()
    resolvedStore = desktop?.cloudSession
      ? createSecureCloudSessionCredentialStore(desktop.cloudSession, serviceOrigin, legacyOrigin)
      : unavailableStore
  } else if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() === 'android') {
      resolvedStore = createSecureCloudSessionCredentialStore({
        async getAccessToken() {
          const result = await androidPlugin.getAccessToken({ serviceOrigin, ...(legacyOrigin ? { legacyOrigin } : {}) })
          if (result.accessToken !== null && typeof result.accessToken !== 'string') {
            throw new CloudCredentialStoreError('secure_storage_unavailable')
          }
          return result.accessToken
        },
        async setAccessToken(token) {
          await androidPlugin.setAccessToken({
            serviceOrigin,
            accessToken: token,
            ...(legacyOrigin ? { legacyOrigin } : {}),
          })
        },
        async clearAccessToken() {
          await androidPlugin.clearAccessToken({ serviceOrigin, ...(legacyOrigin ? { legacyOrigin } : {}) })
        },
      }, serviceOrigin, legacyOrigin)
    } else {
      resolvedStore = unavailableStore
    }
  } else {
    // Browser/PWA tokens are held only in memory and are isolated per service origin.
    resolvedStore = createMemoryCloudSessionCredentialStore()
  }

  resolvedStores.set(serviceOrigin, resolvedStore)
  return resolvedStore
}
