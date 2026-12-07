import { describe, expect, it, vi } from 'vitest'
import {
  CloudCredentialStoreError,
  createMemoryCloudSessionCredentialStore,
  createSecureCloudSessionCredentialStore,
} from './cloudSessionCredentials'

describe('cloud session credential stores', () => {
  const cloudOrigin = 'https://cloud.example'

  it('keeps browser tokens in memory and clears them on logout', async () => {
    const store = createMemoryCloudSessionCredentialStore()

    expect(store.persistence).toBe('memory')
    expect(await store.getAccessToken()).toBeNull()
    await store.setAccessToken('synthetic-token-1234567890')
    expect(await store.getAccessToken()).toBe('synthetic-token-1234567890')
    await store.clearAccessToken()
    expect(await store.getAccessToken()).toBeNull()
  })

  it('validates tokens before passing them to a secure platform bridge', async () => {
    const bridge = {
      getAccessToken: vi.fn(async () => null),
      setAccessToken: vi.fn(async () => undefined),
      clearAccessToken: vi.fn(async () => undefined),
    }
    const store = createSecureCloudSessionCredentialStore(bridge, cloudOrigin, cloudOrigin)

    expect(store.persistence).toBe('secure')
    await expect(store.setAccessToken('  \r\n  ')).rejects.toMatchObject<Partial<CloudCredentialStoreError>>({
      code: 'invalid_token',
    })
    await store.setAccessToken(' synthetic-token-1234567890 ')
    expect(bridge.setAccessToken).toHaveBeenCalledWith(
      cloudOrigin,
      'synthetic-token-1234567890',
      cloudOrigin,
    )
    await store.getAccessToken()
    expect(bridge.getAccessToken).toHaveBeenCalledWith(cloudOrigin, cloudOrigin)
    await store.clearAccessToken()
    expect(bridge.clearAccessToken).toHaveBeenCalledWith(cloudOrigin, cloudOrigin)
  })
})
