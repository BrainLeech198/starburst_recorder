import { describe, expect, it } from 'vitest'
import { createCloudSyncEndpointRuntime, loadCloudSyncEndpointSelection, saveCloudSyncEndpointSelection } from './cloudSyncEndpoint'
import type { CloudSyncStateStore } from './cloudSnapshotCheckpoint'

class MemoryState implements CloudSyncStateStore {
  values = new Map<string, string>()
  async getCloudSyncState(key: string) { return this.values.get(key) ?? null }
  async setCloudSyncState(key: string, value: string) { this.values.set(key, value) }
  async deleteCloudSyncState(key: string) { this.values.delete(key) }
}

describe('cloud sync endpoint selection', () => {
  it('defaults missing and malformed preferences to the official endpoint', async () => {
    const state = new MemoryState()
    expect(await loadCloudSyncEndpointSelection(state)).toEqual({ kind: 'official' })

    state.values.set('cloud-sync-active-endpoint-v1', '{broken')
    expect(await loadCloudSyncEndpointSelection(state)).toEqual({ kind: 'official' })
  })

  it('stores only a canonical private HTTPS origin for a local server', async () => {
    const state = new MemoryState()
    await saveCloudSyncEndpointSelection(state, {
      kind: 'local',
      origin: 'https://192.168.1.20:48375/',
    })

    expect(await loadCloudSyncEndpointSelection(state)).toEqual({
      kind: 'local',
      origin: 'https://192.168.1.20:48375',
    })
  })

  it('rejects public, HTTP, and portless local server addresses before storing them', async () => {
    const state = new MemoryState()
    for (const origin of [
      'https://example.com:48375',
      'http://192.168.1.20:48375',
      'https://192.168.1.20',
    ]) {
      await expect(saveCloudSyncEndpointSelection(state, { kind: 'local', origin })).rejects.toThrow()
    }
    expect(state.values.size).toBe(0)
  })

  it('keeps an unavailable official endpoint disabled instead of building an invalid client', () => {
    expect(createCloudSyncEndpointRuntime({ kind: 'official' }, '')).toBeNull()
  })
})
