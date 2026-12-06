import { describe, expect, it } from 'vitest'
import { getCloudSyncDeviceId } from './cloudSyncDevice'

const firstUuid = '00000000-0000-4000-8000-000000000001'
const secondUuid = '00000000-0000-4000-8000-000000000002'

function storageOf(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem(key: string) {
      return values.get(key) ?? null
    },
    setItem(key: string, value: string) {
      values.set(key, value)
    },
  }
}

describe('cloud sync device identity', () => {
  it('creates a UUID once and reuses it on later calls', () => {
    const storage = storageOf()
    let generated = 0
    const generateUuid = () => {
      generated += 1
      return firstUuid
    }

    expect(getCloudSyncDeviceId(storage, generateUuid)).toBe(firstUuid)
    expect(getCloudSyncDeviceId(storage, generateUuid)).toBe(firstUuid)
    expect(generated).toBe(1)
  })

  it('replaces a malformed stored value with a fresh valid UUID', () => {
    const storage = storageOf({ 'starburst.cloud.device-id': 'not-a-uuid' })
    expect(getCloudSyncDeviceId(storage, () => secondUuid)).toBe(secondUuid)
  })

  it('fails closed if the generated ID cannot be persisted', () => {
    const storage = {
      getItem: () => null,
      setItem() {
        throw new Error('storage disabled')
      },
    }

    expect(() => getCloudSyncDeviceId(storage, () => firstUuid)).toThrowError(
      expect.objectContaining({ code: 'device_id_unavailable' }),
    )
  })
})
