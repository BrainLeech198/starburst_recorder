import { describe, expect, it } from 'vitest'
import { createCloudSyncStateNamespace } from './cloudSyncStateNamespace'
import type { CloudSyncEndpointStateStore } from './cloudSyncStateNamespace'

class MemoryState implements CloudSyncEndpointStateStore {
  values = new Map<string, string>()
  async getCloudSyncState(key: string) { return this.values.get(key) ?? null }
  async setCloudSyncState(key: string, value: string) { this.values.set(key, value) }
  async deleteCloudSyncState(key: string) { this.values.delete(key) }
}

describe('cloud sync endpoint state namespace', () => {
  it('keeps each local server cursor and checkpoint separate from other endpoints', async () => {
    const state = new MemoryState()
    const first = createCloudSyncStateNamespace(state, 'https://192.168.1.20:48375')
    const second = createCloudSyncStateNamespace(state, 'https://192.168.1.21:48375')

    await first.setCloudSyncState('cursor', 'first-server')
    await second.setCloudSyncState('cursor', 'second-server')

    expect(await first.getCloudSyncState('cursor')).toBe('first-server')
    expect(await second.getCloudSyncState('cursor')).toBe('second-server')
    expect(await state.getCloudSyncState('cursor')).toBeNull()
  })

  it('preserves the unscoped legacy store for the official server', async () => {
    const state = new MemoryState()
    const unscoped = createCloudSyncStateNamespace(state, null)

    await unscoped.setCloudSyncState('cloud-sync-cursor-v1:account:device', 'legacy')

    expect(await state.getCloudSyncState('cloud-sync-cursor-v1:account:device')).toBe('legacy')
  })

  it('deletes only the selected endpoint checkpoint', async () => {
    const state = new MemoryState()
    const first = createCloudSyncStateNamespace(state, 'https://192.168.1.20:48375')
    const second = createCloudSyncStateNamespace(state, 'https://192.168.1.21:48375')
    await first.setCloudSyncState('upload', 'first')
    await second.setCloudSyncState('upload', 'second')

    await first.deleteCloudSyncState('upload')

    expect(await first.getCloudSyncState('upload')).toBeNull()
    expect(await second.getCloudSyncState('upload')).toBe('second')
  })
})
