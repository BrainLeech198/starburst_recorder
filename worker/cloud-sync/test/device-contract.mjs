import assert from 'node:assert/strict'
import test from 'node:test'
import { becomePrimary, listDevices } from '../src/devices.js'

function createDbMock() {
  const state = {
    id: 'account-1',
    primary_device_id: 'device-a',
    source_epoch: 1,
    revision: 7,
  }
  const devices = [
    { account_id: 'account-1', device_id: 'device-a', device_name: '手机', platform: 'android', first_seen_at: 1, last_seen_at: 2, revoked_at: null },
    { account_id: 'account-1', device_id: 'device-b', device_name: '电脑', platform: 'desktop', first_seen_at: 3, last_seen_at: 4, revoked_at: null },
  ]
  let raceOnWrite = false
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (/FROM cloud_accounts/.test(sql)) return { ...state }
              return null
            },
            async all() {
              return { results: devices.filter((device) => device.account_id === values[0]) }
            },
            async run() {
              if (/UPDATE cloud_accounts/.test(sql)) {
                if (raceOnWrite) {
                  state.revision += 1
                  return { meta: { changes: 0 } }
                }
                if (state.source_epoch !== values[2] || state.revision !== values[3]) {
                  return { meta: { changes: 0 } }
                }
                state.primary_device_id = values[0]
                state.source_epoch += 1
                return { meta: { changes: 1 } }
              }
              return { meta: { changes: 0 } }
            },
          }
        },
      }
    },
  }
  return { DB, state, setRaceOnWrite(value) { raceOnWrite = value } }
}

function session(deviceId = 'device-b') {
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
  assert.deepEqual(await response.json(), {
    primaryDeviceId: 'device-a',
    sourceEpoch: 1,
    revision: 7,
    devices: [
      { deviceId: 'device-a', deviceName: '手机', platform: 'android', firstSeenAt: 1, lastSeenAt: 2, revokedAt: null, isPrimary: true },
      { deviceId: 'device-b', deviceName: '电脑', platform: 'desktop', firstSeenAt: 3, lastSeenAt: 4, revokedAt: null, isPrimary: false },
    ],
  })
})

test('only the authenticated device can become primary and a successful handoff increments the epoch', async () => {
  const mock = createDbMock()
  const response = await becomePrimary(promoteRequest(), { DB: mock.DB }, session())
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.primaryDeviceId, 'device-b')
  assert.equal(result.sourceEpoch, 2)
  assert.equal(result.revision, 7)
  assert.equal(result.devices.find((device) => device.deviceId === 'device-b').isPrimary, true)
})

test('stale source epoch or revision is rejected without changing the primary', async () => {
  const mock = createDbMock()
  const response = await becomePrimary(promoteRequest(1, 6), { DB: mock.DB }, session())
  assert.equal(response.status, 409)
  assert.deepEqual(await response.json(), {
    error: {
      code: 'source_state_changed',
      message: '账户主源或远端版本已变化，请重新比较后再操作。',
      primaryDeviceId: 'device-a',
      sourceEpoch: 1,
      revision: 7,
    },
  })
  assert.equal(mock.state.primary_device_id, 'device-a')
})

test('a concurrent source change between read and compare-and-set is rejected', async () => {
  const mock = createDbMock()
  mock.setRaceOnWrite(true)
  const response = await becomePrimary(promoteRequest(), { DB: mock.DB }, session())
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.revision, 8)
  assert.equal(mock.state.primary_device_id, 'device-a')
})

test('source handoff rejects malformed compare state', async () => {
  const { DB } = createDbMock()
  const response = await becomePrimary(promoteRequest(0, -1), { DB }, session())
  assert.equal(response.status, 400)
})
