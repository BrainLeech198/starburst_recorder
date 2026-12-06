const DEVICE_ID_KEY = 'starburst.cloud.device-id'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export interface CloudDeviceIdStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export class CloudDeviceIdentityError extends Error {
  constructor(readonly code: 'device_id_unavailable') {
    super(code)
    this.name = 'CloudDeviceIdentityError'
  }
}

function createUuid() {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.getRandomValues) throw new CloudDeviceIdentityError('device_id_unavailable')
  if (typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function browserStorage(): CloudDeviceIdStorage {
  try {
    return window.localStorage
  } catch {
    throw new CloudDeviceIdentityError('device_id_unavailable')
  }
}

/** Stable installation ID; intentionally local-only and excluded from user backup data. */
export function getCloudSyncDeviceId(
  storage: CloudDeviceIdStorage = browserStorage(),
  generateUuid: () => string = createUuid,
) {
  try {
    const existing = storage.getItem(DEVICE_ID_KEY)
    if (existing && UUID_PATTERN.test(existing)) return existing

    const next = generateUuid()
    if (!UUID_PATTERN.test(next)) throw new CloudDeviceIdentityError('device_id_unavailable')
    storage.setItem(DEVICE_ID_KEY, next)
    if (storage.getItem(DEVICE_ID_KEY) !== next) {
      throw new CloudDeviceIdentityError('device_id_unavailable')
    }
    return next
  } catch (error) {
    if (error instanceof CloudDeviceIdentityError) throw error
    throw new CloudDeviceIdentityError('device_id_unavailable')
  }
}
