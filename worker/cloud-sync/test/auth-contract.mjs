import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createOtpCode, normalizeEmail, normalizeOtpIdentity, normalizePhone, requestOtp, verifyOtp } from '../src/auth.js'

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
