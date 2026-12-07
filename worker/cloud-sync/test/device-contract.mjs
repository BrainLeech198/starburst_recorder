import assert from 'node:assert/strict'
import test from 'node:test'
import { becomePrimary, listDevices, revokeDevice } from '../src/devices.js'

const DEVICE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const DEVICE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const DEVICE_C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

function createDbMock() {
  const state = {
    id: 'account-1',
    primary_device_id: DEVICE_A,
    source_epoch: 1,
    revision: 7,
  }
  const devices = [
    { account_id: 'account-1', device_id: DEVICE_A, device_name: '手机', platform: 'android', first_seen_at: 1, last_seen_at: 2, revoked_at: null },
    { account_id: 'account-1', device_id: DEVICE_B, device_name: '电脑', platform: 'desktop', first_seen_at: 3, last_seen_at: 4, revoked_at: null },
    { account_id: 'account-1', device_id: DEVICE_C, device_name: '旧平板', platform: 'android', first_seen_at: 5, last_seen_at: 6, revoked_at: null },
  ]
  const sessions = [
    { account_id: 'account-1', device_id: DEVICE_A, revoked_at: null },
    { account_id: 'account-1', device_id: DEVICE_C, revoked_at: null },
    { account_id: 'account-1', device_id: DEVICE_C, revoked_at: null },
  ]
  let raceOnPromotion = false
  let primaryBeforeBatch = null

  function statement(sql, values) {
    return {
      async first() {
        if (/FROM cloud_accounts/.test(sql)) return { ...state }
        if (/FROM cloud_devices/.test(sql)) {
          const device = devices.find((item) => item.account_id === values[0] && item.device_id === values[1])
          return device ? { device_id: device.device_id, revoked_at: device.revoked_at } : null
        }
        return null
      },
      async all() {
        return { results: devices.filter((device) => device.account_id === values[0]) }
      },
      async run() {
        if (/UPDATE cloud_accounts/.test(sql)) {
          if (raceOnPromotion) {
            state.revision += 1
            return { meta: { changes: 0 } }
          }
          const activeDevice = devices.find((item) => item.account_id === values[4] && item.device_id === values[5])
          if (
            state.source_epoch !== values[2] || state.revision !== values[3] ||
            !activeDevice || activeDevice.revoked_at !== null
          ) return { meta: { changes: 0 } }
          state.primary_device_id = values[0]
          state.source_epoch += 1
          return { meta: { changes: 1 } }
        }
        if (/UPDATE cloud_devices/.test(sql)) {
          const device = devices.find((item) => item.account_id === values[1] && item.device_id === values[2])
          if (!device || device.revoked_at !== null || state.primary_device_id === values[4]) {
            return { meta: { changes: 0 } }
          }
          device.revoked_at = values[0]
          return { meta: { changes: 1 } }
        }
        if (/UPDATE auth_sessions/.test(sql)) {
          const device = devices.find((item) => item.account_id === values[3] && item.device_id === values[4])
          if (!device || device.revoked_at === null || state.primary_device_id === values[6]) {
            return { meta: { changes: 0 } }
          }
          let changes = 0
          for (const item of sessions) {
            if (item.account_id === values[1] && item.device_id === values[2] && item.revoked_at === null) {
              item.revoked_at = values[0]
              changes += 1
            }
          }
          return { meta: { changes } }
        }
        return { meta: { changes: 0 } }
      },
    }
  }

  const DB = {
    prepare(sql) {
      return { bind: (...values) => statement(sql, values) }
    },
    async batch(statements) {
      if (primaryBeforeBatch) {
        state.primary_device_id = primaryBeforeBatch
        primaryBeforeBatch = null
      }
      const results = []
      for (const item of statements) results.push(await item.run())
      return results
    },
  }
  return {
    DB,
    state,
    devices,
    sessions,
    setRaceOnPromotion(value) { raceOnPromotion = value },
    setPrimaryBeforeBatch(deviceId) { primaryBeforeBatch = deviceId },
  }
}

function session(deviceId = DEVICE_B) {
  return { accountId: 'account-1', deviceId }
}

function promoteRequest(expectedSourceEpoch = 1, expectedRevision = 7) {
  return new Request('https://worker.example.test/v1/devices/primary', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedSourceEpoch, expectedRevision }),
  })
}

test('device listing reports the current primary, source epoch, and remote revision', async () => {
  const { DB } = createDbMock()
  const response = await listDevices({ DB }, session())
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.primaryDeviceId, DEVICE_A)
  assert.equal(result.sourceEpoch, 1)
  assert.equal(result.revision, 7)
  assert.equal(result.devices.find((device) => device.deviceId === DEVICE_A).isPrimary, true)
  assert.equal(result.devices.find((device) => device.deviceId === DEVICE_B).isPrimary, false)
})

test('only the authenticated device can become primary and a successful handoff increments the epoch', async () => {
  const mock = createDbMock()
  const response = await becomePrimary(promoteRequest(), { DB: mock.DB }, session())
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.primaryDeviceId, DEVICE_B)
  assert.equal(result.sourceEpoch, 2)
  assert.equal(result.revision, 7)
  assert.equal(result.devices.find((device) => device.deviceId === DEVICE_B).isPrimary, true)
})

test('stale source epoch or revision is rejected without changing the primary', async () => {
  const mock = createDbMock()
  const response = await becomePrimary(promoteRequest(1, 6), { DB: mock.DB }, session())
  assert.equal(response.status, 409)
  assert.deepEqual(await response.json(), {
    error: {
      code: 'source_state_changed',
      message: '账户主源或远端版本已变化，请重新比较后再操作。',
      primaryDeviceId: DEVICE_A,
      sourceEpoch: 1,
      revision: 7,
    },
  })
  assert.equal(mock.state.primary_device_id, DEVICE_A)
})

test('a concurrent source change between read and compare-and-set is rejected', async () => {
  const mock = createDbMock()
  mock.setRaceOnPromotion(true)
  const response = await becomePrimary(promoteRequest(), { DB: mock.DB }, session())
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.revision, 8)
  assert.equal(mock.state.primary_device_id, DEVICE_A)
})

test('source handoff rejects malformed compare state', async () => {
  const { DB } = createDbMock()
  const response = await becomePrimary(promoteRequest(0, -1), { DB }, session())
  assert.equal(response.status, 400)
})

test('revoking an inactive device retains its row and revokes every session on it', async () => {
  const mock = createDbMock()
  const response = await revokeDevice({ DB: mock.DB }, session(), DEVICE_C)
  const result = await response.json()
  const device = result.devices.find((item) => item.deviceId === DEVICE_C)
  assert.equal(response.status, 200)
  assert.ok(device.revokedAt > 0)
  assert.equal(device.isPrimary, false)
  assert.equal(mock.sessions.filter((item) => item.device_id === DEVICE_C).every((item) => item.revoked_at === device.revokedAt), true)
})

test('current device must use sign out instead of revocation', async () => {
  const mock = createDbMock()
  const response = await revokeDevice({ DB: mock.DB }, session(), DEVICE_B)
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.code, 'cannot_revoke_current_device')
})

test('the current primary cannot be revoked', async () => {
  const mock = createDbMock()
  const response = await revokeDevice({ DB: mock.DB }, session(), DEVICE_A)
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.code, 'primary_device_cannot_be_revoked')
  assert.equal(mock.devices.find((item) => item.device_id === DEVICE_A).revoked_at, null)
})

test('device lookup is scoped to the authenticated account', async () => {
  const mock = createDbMock()
  const response = await revokeDevice({ DB: mock.DB }, session(), 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')
  assert.equal(response.status, 404)
  assert.equal((await response.json()).error.code, 'device_not_found')
})

test('repeating a revocation is safe and cleans up any remaining device sessions', async () => {
  const mock = createDbMock()
  const existingRevocation = 1234
  mock.devices.find((item) => item.device_id === DEVICE_C).revoked_at = existingRevocation
  const response = await revokeDevice({ DB: mock.DB }, session(), DEVICE_C)
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.devices.find((item) => item.deviceId === DEVICE_C).revokedAt, existingRevocation)
  assert.equal(mock.sessions.filter((item) => item.device_id === DEVICE_C).every((item) => item.revoked_at !== null), true)
})

test('a concurrent promotion prevents revoking that newly primary device', async () => {
  const mock = createDbMock()
  mock.setPrimaryBeforeBatch(DEVICE_C)
  const response = await revokeDevice({ DB: mock.DB }, session(), DEVICE_C)
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.code, 'primary_device_cannot_be_revoked')
  assert.equal(mock.devices.find((item) => item.device_id === DEVICE_C).revoked_at, null)
  assert.equal(mock.sessions.filter((item) => item.device_id === DEVICE_C).every((item) => item.revoked_at === null), true)
})

test('a revoked device cannot become primary', async () => {
  const mock = createDbMock()
  mock.devices.find((item) => item.device_id === DEVICE_B).revoked_at = 1234
  const response = await becomePrimary(promoteRequest(), { DB: mock.DB }, session())
  assert.equal(response.status, 401)
  assert.equal((await response.json()).error.code, 'device_revoked')
  assert.equal(mock.state.primary_device_id, DEVICE_A)
})

test('revocation rejects a malformed device identifier', async () => {
  const { DB } = createDbMock()
  const response = await revokeDevice({ DB }, session(), 'bad-id')
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, 'invalid_device_id')
})
