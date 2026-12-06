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
  getAccessToken: () => Promise<string | null>
  setAccessToken: (token: string) => Promise<void>
  clearAccessToken: () => Promise<void>
}

interface AndroidCloudCredentialPlugin {
  getAccessToken: () => Promise<{ accessToken: string | null }>
  setAccessToken: (options: { accessToken: string }) => Promise<void>
  clearAccessToken: () => Promise<void>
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
): CloudSessionCredentialStore {
  return {
    persistence: 'secure',
    getAccessToken: () => bridge.getAccessToken(),
    async setAccessToken(token) {
      await bridge.setAccessToken(validateToken(token))
    },
    clearAccessToken: () => bridge.clearAccessToken(),
  }
}

const androidPlugin = registerPlugin<AndroidCloudCredentialPlugin>('CloudCredential')
const browserStore = createMemoryCloudSessionCredentialStore()
let resolvedStore: CloudSessionCredentialStore | null = null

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

export function getCloudSessionCredentialStore(): CloudSessionCredentialStore {
  if (resolvedStore) return resolvedStore

  if (desktopBridge()?.isDesktop) {
    const desktop = desktopBridge()
    resolvedStore = desktop?.cloudSession
      ? createSecureCloudSessionCredentialStore(desktop.cloudSession)
      : unavailableStore
  } else if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() === 'android') {
      resolvedStore = createSecureCloudSessionCredentialStore({
        async getAccessToken() {
          const result = await androidPlugin.getAccessToken()
          if (result.accessToken !== null && typeof result.accessToken !== 'string') {
            throw new CloudCredentialStoreError('secure_storage_unavailable')
          }
          return result.accessToken
        },
        async setAccessToken(token) {
          await androidPlugin.setAccessToken({ accessToken: token })
        },
        async clearAccessToken() {
          await androidPlugin.clearAccessToken()
        },
      })
    } else {
      resolvedStore = unavailableStore
    }
  } else {
    // A browser tab/PWA holds the token only for this JS runtime; reload clears it.
    resolvedStore = browserStore
  }

  return resolvedStore
}
