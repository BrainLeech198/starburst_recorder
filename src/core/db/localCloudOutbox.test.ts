import { describe, expect, it } from 'vitest'
import {
  acknowledgeLocalCloudChange,
  markLocalCloudChange,
  pendingLocalCloudChanges,
} from './localCloudOutbox'

class MemoryStorage implements Storage {
  private values = new Map<string, string>()
  get length() { return this.values.size }
  clear() { this.values.clear() }
  getItem(key: string) { return this.values.get(key) ?? null }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  removeItem(key: string) { this.values.delete(key) }
  setItem(key: string, value: string) { this.values.set(key, String(value)) }
}

describe('localStorage cloud outbox', () => {
  it('coalesces edits, reads only allowlisted current values, and protects newer edits from stale acknowledgements', () => {
    const storage = new MemoryStorage()
    markLocalCloudChange('sb_locale', 'upsert', storage)
    storage.setItem('sb_locale', 'zh')
    const earlier = pendingLocalCloudChanges(['sb_locale'], storage)[0]
    if (!earlier) throw new Error('expected a pending preference')

    markLocalCloudChange('sb_locale', 'upsert', storage)
    storage.setItem('sb_locale', 'en')
    storage.setItem('sb_cloud_token', 'must-not-be-read')

    expect(pendingLocalCloudChanges(['sb_locale'], storage)).toEqual([
      expect.objectContaining({ value: 'en', marker: expect.objectContaining({ key: 'sb_locale' }) }),
    ])
    expect(acknowledgeLocalCloudChange(earlier.marker, storage)).toBe(false)
  })

  it('keeps deletion as a tombstone and clears only the acknowledged marker', () => {
    const storage = new MemoryStorage()
    markLocalCloudChange('sb_assistant_memories', 'delete', storage)
    const pending = pendingLocalCloudChanges(['sb_assistant_memories'], storage)[0]
    if (!pending) throw new Error('expected a pending deletion')
    expect(pending.marker.operation).toBe('delete')
    expect(pending.value).toBeNull()
    expect(acknowledgeLocalCloudChange(pending.marker, storage)).toBe(true)
    expect(pendingLocalCloudChanges(['sb_assistant_memories'], storage)).toEqual([])
  })
})
