import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { beijingOtpQuotaWindow, createOtpCode, normalizeEmail, normalizeOtpIdentity, normalizePhone, requestOtp, verifyLocalPairing, verifyOtp } from '../src/auth.js'

function otpRequest(channel = 'email', identifier = 'User@Example.com', ipAddress = null) {
  const headers = { 'content-type': 'application/json' }
  if (ipAddress) headers['cf-connecting-ip'] = ipAddress
  return new Request('https://worker.example.test/v1/auth/otp/request', {
    method: 'POST',
    headers,
    body: JSON.stringify({ channel, identifier }),
  })
}

function emptyAuthDatabase() {
  const database = { queries: [], batches: [], challenge: null, accountId: randomUUID(), dailyQuota: 0 }
  database.prepare = (sql) => {
    const statement = {
      sql,
      params: [],
      bind(...params) {
        statement.params = params
        return statement
      },
      async first() {
        database.queries.push(statement)
        if (sql.includes('SELECT id, identity_type, identity_key, code_digest')) return database.challenge
        if (sql.includes('SELECT account_id FROM cloud_account_identities')) return { account_id: database.accountId }
        return { request_count: 0, oldest_at: null, latest_at: null }
      },
      async run() {
        database.queries.push(statement)
        if (sql.includes('INSERT INTO email_otp_daily_quota')) {
          const maxPerDay = statement.params[1]
          if (database.dailyQuota >= maxPerDay) return { meta: { changes: 0 } }
          database.dailyQuota += 1
          return { meta: { changes: 1 } }
        }
        if (sql.includes('UPDATE otp_challenges SET consumed_at = ?') && database.challenge) {
          database.challenge.consumed_at = statement.params[0]
        }
        return { meta: { changes: 1 } }
      },
    }
    return statement
  }
  database.batch = async (statements) => {
    database.batches.push(statements)
    const challengeInsert = statements.find(({ sql }) => sql.includes('INSERT INTO otp_challenges'))
    if (challengeInsert) {
      const [id, identity_type, identity_key, code_digest, , , expires_at, purpose, target_account_id] = challengeInsert.params
      database.challenge = { id, identity_type, identity_key, code_digest, expires_at, attempt_count: 0, consumed_at: null, purpose, target_account_id }
    }
    return []
  }
  return database
}

function remoteEmailEnv(DB = emptyAuthDatabase()) {
  return {
    CLOUD_SYNC_MODE: 'remote',
    EMAIL_LOOKUP_HMAC_KEY: 'email-lookup-secret-1234567890-abcdef',
    IP_RATE_LIMIT_HMAC_KEY: 'ip-rate-limit-secret-1234567890-abcd',
    OTP_CODE_HMAC_KEY: 'otp-code-secret-1234567890-abcdefghi',
    DB,
  }
}

test('phone normalization accepts E.164 and rejects ambiguous local formats', () => {
  assert.equal(normalizePhone('+8613800138000'), '+8613800138000')
  assert.equal(normalizePhone(' +12025550123 '), '+12025550123')
  for (const value of ['13800138000', '+86 13800138000', '+0123456789', '+123', null]) {
    assert.equal(normalizePhone(value), null)
  }
})

test('email normalization trims and lowercases a valid address', () => {
  assert.equal(normalizeEmail('  Diary.User+cloud@Example.COM  '), 'diary.user+cloud@example.com')
  for (const value of ['', 'user', 'user@localhost', '@example.com', 'user@@example.com', 'user..name@example.com', null]) {
    assert.equal(normalizeEmail(value), null)
  }
})

test('OTP identity parsing supports both channels and keeps the legacy phone shape', () => {
  assert.deepEqual(normalizeOtpIdentity('email', 'User@Example.com'), {
    channel: 'email',
    value: 'user@example.com',
  })
  assert.deepEqual(normalizeOtpIdentity('phone', '+8613800138000'), {
    channel: 'phone',
    value: '+8613800138000',
  })
  assert.equal(normalizeOtpIdentity('sms', '+8613800138000'), null)
})

test('OTP generation always returns six decimal digits, including leading zeroes', () => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    assert.match(createOtpCode(), /^\d{6}$/)
  }
})

test('email OTP quota resets at midnight Beijing time', () => {
  const beforeMidnight = Date.UTC(2026, 0, 1, 15, 59, 59, 999)
  const midnight = Date.UTC(2026, 0, 1, 16, 0, 0, 0)

  assert.deepEqual(beijingOtpQuotaWindow(beforeMidnight), {
    dayKey: '2026-01-01',
    resetAt: midnight,
  })
  assert.deepEqual(beijingOtpQuotaWindow(midnight), {
    dayKey: '2026-01-02',
    resetAt: Date.UTC(2026, 0, 2, 16, 0, 0, 0),
  })
})

test('OTP endpoints stay disabled outside local mode before touching storage', async () => {
  const request = new Request('https://worker.example.test/v1/auth/otp/request', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ channel: 'email', identifier: 'user@example.com' }),
  })
  const verify = new Request('https://worker.example.test/v1/auth/otp/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ channel: 'email', identifier: 'user@example.com', challengeId: randomUUID(), code: '123456' }),
  })
  const env = { CLOUD_SYNC_MODE: 'disabled' }

  assert.equal((await requestOtp(request, env)).status, 503)
  assert.equal((await verifyOtp(verify, env)).status, 503)
})

test('local pairing rejects an oversized streamed body before checking a code', async () => {
  let consumed = 0
  const request = new Request('https://local.test/v1/local/pair', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: 'x'.repeat(64 * 1024),
  })
  const response = await verifyLocalPairing(request, {
    CLOUD_SYNC_MODE: 'local',
    LOCAL_PAIRING: { consume() { consumed += 1; return false } },
  })
  assert.equal(response.status, 400)
  assert.equal(consumed, 0)
})

test('remote OTP requests send email only after storing a hashed challenge', async () => {
  const DB = emptyAuthDatabase()
  const sent = []
  const response = await requestOtp(otpRequest(), remoteEmailEnv(DB), {
    sendEmail: async (message) => { sent.push(message) },
  })
  const payload = await response.json()

  assert.equal(response.status, 200)
  assert.equal(payload.delivery, 'email')
  assert.equal(payload.channel, 'email')
  assert.equal('debugCode' in payload, false)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].recipient, 'user@example.com')
  assert.match(sent[0].code, /^\d{6}$/)
  assert.equal(DB.batches.length, 1)
  const challengeInsert = DB.batches[0].find(({ sql }) => sql.includes('INSERT INTO otp_challenges'))
  assert.match(challengeInsert.params[3], /^[a-f0-9]{64}$/)
  assert.notEqual(challengeInsert.params[3], sent[0].code)
})

test('remote email OTP verification consumes the challenge and creates a device session', async () => {
  const DB = emptyAuthDatabase()
  const sent = []
  const env = remoteEmailEnv(DB)
  const requestResponse = await requestOtp(otpRequest(), env, {
    sendEmail: async (message) => { sent.push(message) },
  })
  const challenge = await requestResponse.json()
  const deviceId = randomUUID()
  const verifyRequest = new Request('https://worker.example.test/v1/auth/otp/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      channel: 'email',
      identifier: 'user@example.com',
      challengeId: challenge.challengeId,
      code: sent[0].code,
      deviceId,
      deviceName: 'Synthetic device',
      platform: 'web',
    }),
  })

  const response = await verifyOtp(verifyRequest, env)
  const session = await response.json()

  assert.equal(response.status, 200)
  assert.equal(session.accountId, DB.accountId)
  assert.equal(session.deviceId, deviceId)
  assert.match(session.accessToken, /^[A-Za-z0-9_-]{40,}$/)
  assert.ok(DB.challenge.consumed_at > 0)
  assert.ok(DB.batches.length >= 3)
})

test('remote email OTP refuses the 51st daily send before calling SMTP', async () => {
  const DB = emptyAuthDatabase()
  const env = remoteEmailEnv(DB)
  const sent = []
  const sendEmail = async (message) => { sent.push(message) }

  for (let index = 0; index < 50; index += 1) {
    const response = await requestOtp(
      otpRequest('email', `user${index}@example.com`, `synthetic-ip-${index}`),
      env,
      { sendEmail },
    )
    assert.equal(response.status, 200)
  }

  const blocked = await requestOtp(
    otpRequest('email', 'user50@example.com', 'synthetic-ip-50'),
    env,
    { sendEmail },
  )
  const payload = await blocked.json()

  assert.equal(blocked.status, 429)
  assert.equal(payload.error.code, 'otp_rate_limited')
  assert.equal(payload.error.retryAfterSeconds > 0, true)
  assert.equal(sent.length, 50)
  assert.equal(DB.dailyQuota, 50)
  assert.equal(DB.batches.length, 50)
})

test('remote OTP requests fail closed for phone and consume a challenge when email delivery fails', async () => {
  const unusedDatabase = { prepare() { throw new Error('storage must not be queried') } }
  const phoneResponse = await requestOtp(
    otpRequest('phone', '+8613800138000'),
    remoteEmailEnv(unusedDatabase),
    { sendEmail: async () => { throw new Error('must not send') } },
  )
  assert.equal(phoneResponse.status, 503)
  assert.equal((await phoneResponse.json()).error.code, 'otp_channel_unavailable')

  const DB = emptyAuthDatabase()
  const emailResponse = await requestOtp(otpRequest(), remoteEmailEnv(DB), {
    sendEmail: async () => { throw new Error('provider details are not exposed') },
  })
  assert.equal(emailResponse.status, 503)
  assert.equal((await emailResponse.json()).error.code, 'otp_delivery_failed')
  assert.ok(DB.queries.some(({ sql }) => sql.includes('UPDATE otp_challenges SET consumed_at = ?')))
  assert.equal(DB.dailyQuota, 1)
})
