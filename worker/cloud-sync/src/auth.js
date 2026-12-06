const encoder = new TextEncoder()
const OTP_TTL_MS = 5 * 60 * 1000
const OTP_RESEND_MS = 60 * 1000
const OTP_WINDOW_MS = 60 * 60 * 1000
const OTP_MAX_PER_PHONE = 5
const OTP_MAX_PER_IP = 20
const OTP_MAX_ATTEMPTS = 5
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const CHALLENGE_RETENTION_MS = 24 * 60 * 60 * 1000
const SESSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
const PLATFORMS = new Set(['web', 'android', 'desktop', 'unknown'])

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  })
}

function errorResponse(code, status, message, extra = {}) {
  const { headers, ...body } = extra
  return jsonResponse({ error: { code, message, ...body } }, status, headers)
}

async function readSmallJson(request) {
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null && Number(contentLength) > 16 * 1024) return null
  const text = await request.text()
  if (encoder.encode(text).byteLength > 16 * 1024) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function normalizePhone(value) {
  if (typeof value !== 'string') return null
  const phone = value.trim()
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null
}

function authSecret(env, name) {
  const configured = env[name]
  const secret = configured || (env.CLOUD_SYNC_MODE === 'local' ? env.LOCAL_DEV_TOKEN : '')
  if (typeof secret !== 'string' || encoder.encode(secret).byteLength < 32) {
    throw new Error(`AUTH_SECRET_UNAVAILABLE:${name}`)
  }
  return secret
}

function bytesToHex(bytes) {
  return [...bytes].map((part) => part.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) return null
  const bytes = new Uint8Array(new ArrayBuffer(32))
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

async function hmacHex(env, secretName, value) {
  const keyBytes = encoder.encode(authSecret(env, secretName))
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return bytesToHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))))
}

async function sha256Hex(value) {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
}

function secureHexEqual(left, right) {
  const leftBytes = hexToBytes(left)
  const rightBytes = hexToBytes(right)
  if (!leftBytes || !rightBytes) return false
  let mismatch = 0
  for (let index = 0; index < leftBytes.length; index += 1) mismatch |= leftBytes[index] ^ rightBytes[index]
  return mismatch === 0
}

export function createOtpCode() {
  const maxAccepted = Math.floor(0x100000000 / 1_000_000) * 1_000_000
  const random = new Uint32Array(1)
  do {
    crypto.getRandomValues(random)
  } while (random[0] >= maxAccepted)
  return String(random[0] % 1_000_000).padStart(6, '0')
}

function createSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function deviceName(value) {
  if (typeof value !== 'string') return '未命名设备'
  const normalized = Array.from(value)
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint >= 0x20 && codePoint !== 0x7f
    })
    .join('')
    .trim()
    .slice(0, 80)
  return normalized || '未命名设备'
}

function retryAfterSeconds(now, resetAt) {
  return Math.max(1, Math.ceil((resetAt - now) / 1000))
}

function rateLimitedResponse(now, resetAt) {
  const retryAfter = retryAfterSeconds(now, resetAt)
  return errorResponse(
    'otp_rate_limited',
    429,
    '验证码请求过于频繁，请稍后再试。',
    { retryAfterSeconds: retryAfter, headers: { 'retry-after': String(retryAfter) } },
  )
}

async function readRequestCounts(db, column, key, since) {
  return db
    .prepare(
      `SELECT COUNT(*) AS request_count, MIN(created_at) AS oldest_at, MAX(created_at) AS latest_at
       FROM otp_challenges WHERE ${column} = ? AND created_at >= ?`,
    )
    .bind(key, since)
    .first()
}

export async function requestOtp(request, env) {
  if (env.CLOUD_SYNC_MODE !== 'local') {
    return errorResponse('sync_not_enabled', 503, '云同步服务尚未启用。')
  }
  const body = await readSmallJson(request)
  const phone = normalizePhone(body?.phone)
  if (!phone) return errorResponse('invalid_phone', 400, '请输入带国家区号的有效手机号。')

  const now = Date.now()
  const phoneKey = await hmacHex(env, 'PHONE_LOOKUP_HMAC_KEY', `phone:${phone}`)
  const ipAddress = request.headers.get('cf-connecting-ip') || 'local-loopback'
  const ipKey = await hmacHex(env, 'IP_RATE_LIMIT_HMAC_KEY', `ip:${ipAddress}`)
  const [phoneCounts, ipCounts] = await Promise.all([
    readRequestCounts(env.DB, 'phone_key', phoneKey, now - OTP_WINDOW_MS),
    readRequestCounts(env.DB, 'request_ip_key', ipKey, now - OTP_WINDOW_MS),
  ])

  if (phoneCounts.latest_at !== null && now - phoneCounts.latest_at < OTP_RESEND_MS) {
    return rateLimitedResponse(now, phoneCounts.latest_at + OTP_RESEND_MS)
  }
  if (phoneCounts.request_count >= OTP_MAX_PER_PHONE) {
    return rateLimitedResponse(now, phoneCounts.oldest_at + OTP_WINDOW_MS)
  }
  if (ipCounts.request_count >= OTP_MAX_PER_IP) {
    return rateLimitedResponse(now, ipCounts.oldest_at + OTP_WINDOW_MS)
  }

  const challengeId = crypto.randomUUID()
  const code = createOtpCode()
  const codeDigest = await hmacHex(env, 'OTP_CODE_HMAC_KEY', `otp:${challengeId}:${phoneKey}:${code}`)
  const expiresAt = now + OTP_TTL_MS
  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE phone_key = ? AND consumed_at IS NULL')
        .bind(now, phoneKey),
      env.DB.prepare(
        `INSERT INTO otp_challenges
           (id, phone_key, code_digest, request_ip_key, created_at, expires_at, attempt_count)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
      ).bind(challengeId, phoneKey, codeDigest, ipKey, now, expiresAt),
      env.DB.prepare('DELETE FROM otp_challenges WHERE created_at < ?').bind(now - CHALLENGE_RETENTION_MS),
      env.DB.prepare(
        'DELETE FROM auth_sessions WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)',
      ).bind(now, now - SESSION_RETENTION_MS),
    ])
  } catch (error) {
    // The migration trigger repeats the limits atomically with the insert.
    // This second check turns a concurrency race into the same safe 429 response.
    const [latestPhoneCounts, latestIpCounts] = await Promise.all([
      readRequestCounts(env.DB, 'phone_key', phoneKey, now - OTP_WINDOW_MS),
      readRequestCounts(env.DB, 'request_ip_key', ipKey, now - OTP_WINDOW_MS),
    ])
    if (latestPhoneCounts.latest_at !== null && now - latestPhoneCounts.latest_at < OTP_RESEND_MS) {
      return rateLimitedResponse(now, latestPhoneCounts.latest_at + OTP_RESEND_MS)
    }
    if (latestPhoneCounts.request_count >= OTP_MAX_PER_PHONE) {
      return rateLimitedResponse(now, latestPhoneCounts.oldest_at + OTP_WINDOW_MS)
    }
    if (latestIpCounts.request_count >= OTP_MAX_PER_IP) {
      return rateLimitedResponse(now, latestIpCounts.oldest_at + OTP_WINDOW_MS)
    }
    throw error
  }

  const result = {
    challengeId,
    expiresAt,
    resendAfterSeconds: OTP_RESEND_MS / 1000,
    delivery: 'local-mock',
  }
  if (env.LOCAL_OTP_DEBUG === 'true') result.debugCode = code
  return jsonResponse(result, 200)
}

export async function verifyOtp(request, env) {
  if (env.CLOUD_SYNC_MODE !== 'local') {
    return errorResponse('sync_not_enabled', 503, '云同步服务尚未启用。')
  }
  const body = await readSmallJson(request)
  const phone = normalizePhone(body?.phone)
  const challengeId = body?.challengeId
  const code = body?.code
  const deviceId = body?.deviceId
  const platform = body?.platform === undefined ? 'unknown' : body.platform
  if (
    !phone ||
    !isUuid(challengeId) ||
    typeof code !== 'string' ||
    !/^\d{6}$/.test(code) ||
    !isUuid(deviceId)
  ) {
    return errorResponse('invalid_otp_request', 400, '验证码信息格式不正确。')
  }
  if (typeof platform !== 'string' || !PLATFORMS.has(platform)) {
    return errorResponse('invalid_device_platform', 400, '设备类型无效。')
  }

  const now = Date.now()
  const phoneKey = await hmacHex(env, 'PHONE_LOOKUP_HMAC_KEY', `phone:${phone}`)
  const challenge = await env.DB.prepare(
    `SELECT id, phone_key, code_digest, expires_at, attempt_count, consumed_at
     FROM otp_challenges WHERE id = ? AND phone_key = ?`,
  )
    .bind(challengeId, phoneKey)
    .first()
  if (!challenge || challenge.consumed_at !== null || challenge.expires_at <= now) {
    return errorResponse('otp_invalid_or_expired', 401, '验证码无效或已过期，请重新获取。')
  }
  if (challenge.attempt_count >= OTP_MAX_ATTEMPTS) {
    return errorResponse('otp_attempts_exhausted', 429, '尝试次数已用完，请重新获取验证码。')
  }

  const expectedDigest = await hmacHex(
    env,
    'OTP_CODE_HMAC_KEY',
    `otp:${challenge.id}:${phoneKey}:${code}`,
  )
  if (!secureHexEqual(expectedDigest, challenge.code_digest)) {
    await env.DB.prepare(
      `UPDATE otp_challenges
       SET attempt_count = attempt_count + 1,
           consumed_at = CASE WHEN attempt_count + 1 >= ? THEN ? ELSE consumed_at END
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND attempt_count < ?`,
    )
      .bind(OTP_MAX_ATTEMPTS, now, challenge.id, now, OTP_MAX_ATTEMPTS)
      .run()
    return errorResponse('otp_invalid_or_expired', 401, '验证码无效或已过期，请重新获取。')
  }

  const consumed = await env.DB.prepare(
    `UPDATE otp_challenges SET consumed_at = ?
     WHERE id = ? AND phone_key = ? AND consumed_at IS NULL AND expires_at > ? AND attempt_count < ?`,
  )
    .bind(now, challenge.id, phoneKey, now, OTP_MAX_ATTEMPTS)
    .run()
  if (consumed.meta.changes !== 1) {
    return errorResponse('otp_invalid_or_expired', 401, '验证码无效或已过期，请重新获取。')
  }

  const accountIdCandidate = crypto.randomUUID()
  await env.DB.prepare(
    `INSERT INTO cloud_accounts (id, phone_key, created_at, last_authenticated_at)
     VALUES (?, ?, ?, ?) ON CONFLICT(phone_key) DO NOTHING`,
  )
    .bind(accountIdCandidate, phoneKey, now, now)
    .run()
  const account = await env.DB.prepare('SELECT id FROM cloud_accounts WHERE phone_key = ?').bind(phoneKey).first()
  if (!account) throw new Error('AUTH_ACCOUNT_CREATE_FAILED')
  await env.DB.prepare('UPDATE cloud_accounts SET last_authenticated_at = ? WHERE id = ?')
    .bind(now, account.id)
    .run()

  const name = deviceName(body.deviceName)
  const sessionId = crypto.randomUUID()
  const accessToken = createSessionToken()
  const tokenHash = await sha256Hex(accessToken)
  const expiresAt = now + SESSION_TTL_MS
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO cloud_devices
         (account_id, device_id, device_name, platform, first_seen_at, last_seen_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)
       ON CONFLICT(account_id, device_id) DO UPDATE SET
         device_name = excluded.device_name,
         platform = excluded.platform,
         last_seen_at = excluded.last_seen_at,
         revoked_at = NULL`,
    ).bind(account.id, deviceId, name, platform, now, now),
    env.DB.prepare(
      `INSERT INTO auth_sessions
         (id, account_id, device_id, token_hash, created_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    ).bind(sessionId, account.id, deviceId, tokenHash, now, expiresAt),
    env.DB.prepare(
      `UPDATE cloud_accounts SET primary_device_id = COALESCE(primary_device_id, ?)
       WHERE id = ?`,
    ).bind(deviceId, account.id),
  ])

  return jsonResponse({
    accountId: account.id,
    deviceId,
    accessToken,
    expiresAt,
    deviceName: name,
    platform,
  })
}

function bearerToken(request) {
  const header = request.headers.get('authorization') || ''
  const match = /^Bearer ([A-Za-z0-9._~-]{20,512})$/.exec(header)
  return match?.[1] ?? null
}

export async function findOtpSession(request, env) {
  if (env.CLOUD_SYNC_MODE !== 'local') return null
  const token = bearerToken(request)
  if (!token) return null
  const tokenHash = await sha256Hex(token)
  const now = Date.now()
  const session = await env.DB.prepare(
    `SELECT s.id AS session_id, s.account_id, s.device_id, s.expires_at,
            d.device_name, d.platform
     FROM auth_sessions s
     JOIN cloud_devices d ON d.account_id = s.account_id AND d.device_id = s.device_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND d.revoked_at IS NULL`,
  )
    .bind(tokenHash, now)
    .first()
  if (!session) return null
  return {
    accountId: session.account_id,
    deviceId: session.device_id,
    sessionId: session.session_id,
    expiresAt: session.expires_at,
    deviceName: session.device_name,
    platform: session.platform,
    sessionKind: 'otp',
  }
}

export function currentSessionResponse(session) {
  return jsonResponse({
    accountId: session.accountId,
    deviceId: session.deviceId,
    expiresAt: session.expiresAt ?? null,
    deviceName: session.deviceName ?? '本地测试设备',
    platform: session.platform ?? 'local',
  })
}

export async function revokeSession(env, session) {
  if (!session.sessionId) {
    return errorResponse('local_test_token_not_revocable', 409, '本地固定测试令牌不能撤销。')
  }
  const result = await env.DB.prepare(
    'UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
  )
    .bind(Date.now(), session.sessionId)
    .run()
  if (result.meta.changes !== 1) return errorResponse('session_not_active', 401, '会话已结束。')
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
}
