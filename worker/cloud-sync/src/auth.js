const encoder = new TextEncoder()
const OTP_TTL_MS = 5 * 60 * 1000
const OTP_RESEND_MS = 60 * 1000
const OTP_WINDOW_MS = 60 * 60 * 1000
const OTP_MAX_PER_IDENTITY = 5
const OTP_MAX_PER_IP = 20
const EMAIL_OTP_MAX_PER_BEIJING_DAY = 50
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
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
  const maxBytes = 16 * 1024
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null && Number(contentLength) > maxBytes) return null
  if (!request.body) return null

  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return null
  }
}

export function normalizePhone(value) {
  if (typeof value !== 'string') return null
  const phone = value.trim()
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null
}

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  if (email.length === 0 || email.length > 254) return null
  const separator = email.lastIndexOf('@')
  if (separator <= 0 || separator !== email.indexOf('@')) return null
  const local = email.slice(0, separator)
  const domain = email.slice(separator + 1)
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return null
  if (domain.length > 253 || !domain.includes('.')) return null
  const labels = domain.split('.')
  if (labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return null
  return email
}

export function normalizeOtpIdentity(channel, value) {
  if (channel === 'email') {
    const email = normalizeEmail(value)
    return email ? { channel, value: email } : null
  }
  if (channel === 'phone') {
    const phone = normalizePhone(value)
    return phone ? { channel, value: phone } : null
  }
  return null
}

function otpIdentity(body) {
  // Keep the previous phone-only request shape working for older clients.
  const channel = body?.channel ?? (typeof body?.phone === 'string' ? 'phone' : null)
  const value = body?.identifier ?? (channel === 'phone' ? body?.phone : null)
  return normalizeOtpIdentity(channel, value)
}

function identitySecretName(channel) {
  return channel === 'email' ? 'EMAIL_LOOKUP_HMAC_KEY' : 'PHONE_LOOKUP_HMAC_KEY'
}

async function lookupIdentityKey(env, identity) {
  return hmacHex(env, identitySecretName(identity.channel), `${identity.channel}:${identity.value}`)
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

async function readIdentityRequestCounts(db, identityType, identityKey, since) {
  return db
    .prepare(
      `SELECT COUNT(*) AS request_count, MIN(created_at) AS oldest_at, MAX(created_at) AS latest_at
       FROM otp_challenges WHERE identity_type = ? AND identity_key = ? AND created_at >= ?`,
    )
    .bind(identityType, identityKey, since)
    .first()
}

async function readIpRequestCounts(db, ipKey, since) {
  return db
    .prepare(
      `SELECT COUNT(*) AS request_count, MIN(created_at) AS oldest_at, MAX(created_at) AS latest_at
       FROM otp_challenges WHERE request_ip_key = ? AND created_at >= ?`,
    )
    .bind(ipKey, since)
    .first()
}

export function beijingOtpQuotaWindow(now) {
  const dayStart = Math.floor((now + BEIJING_OFFSET_MS) / DAY_MS) * DAY_MS - BEIJING_OFFSET_MS
  return {
    dayKey: new Date(dayStart + BEIJING_OFFSET_MS).toISOString().slice(0, 10),
    resetAt: dayStart + DAY_MS,
  }
}

async function reserveEmailOtpDailySlot(db, now) {
  const { dayKey, resetAt } = beijingOtpQuotaWindow(now)
  await db.prepare('DELETE FROM email_otp_daily_quota WHERE day_key < ?').bind(dayKey).run()
  const reservation = await db.prepare(
    `INSERT INTO email_otp_daily_quota (day_key, reserved_count)
     VALUES (?, 1)
     ON CONFLICT(day_key) DO UPDATE SET reserved_count = reserved_count + 1
     WHERE reserved_count < ?`,
  ).bind(dayKey, EMAIL_OTP_MAX_PER_BEIJING_DAY).run()
  return { reserved: reservation.meta?.changes === 1, resetAt }
}

export async function requestOtp(request, env, options = {}) {
  const localMode = env.CLOUD_SYNC_MODE === 'local'
  const remoteMode = env.CLOUD_SYNC_MODE === 'remote'
  if (!localMode && !remoteMode) {
    return errorResponse('sync_not_enabled', 503, '云同步服务尚未启用。')
  }
  const body = await readSmallJson(request)
  const identity = otpIdentity(body)
  if (!identity) return errorResponse('invalid_otp_identity', 400, '邮箱或手机号格式不正确。')
  if (remoteMode && identity.channel !== 'email') {
    return errorResponse('otp_channel_unavailable', 503, '手机号验证码服务尚未配置。')
  }
  const purpose = options.purpose === 'link' ? 'link' : 'login'
  const targetAccountId = purpose === 'link' ? options.session?.accountId : null
  if (purpose === 'link' && !targetAccountId) {
    return errorResponse('unauthorized', 401, '登录会话无效或已过期。')
  }
  if (remoteMode && typeof options.sendEmail !== 'function') {
    return errorResponse('otp_email_unavailable', 503, '邮箱验证码服务尚未配置。')
  }

  if (purpose === 'link') {
    const accountSource = await env.DB.prepare(
      'SELECT auth_source FROM cloud_accounts WHERE id = ?',
    ).bind(targetAccountId).first()
    if (accountSource?.auth_source === 'local_pairing') {
      return errorResponse('local_pairing_identity_unavailable', 409, '局域网配对账户不能绑定邮箱或手机号。')
    }
    const channelAlreadyBound = await env.DB.prepare(
      'SELECT 1 FROM cloud_account_identities WHERE account_id = ? AND identity_type = ? LIMIT 1',
    ).bind(targetAccountId, identity.channel).first()
    if (channelAlreadyBound) {
      return errorResponse('identity_channel_already_bound', 409, '该账户已经绑定此类登录方式。')
    }
  }

  const now = Date.now()
  const identityKey = await lookupIdentityKey(env, identity)
  const ipAddress = request.headers.get('cf-connecting-ip') || 'local-loopback'
  const ipKey = await hmacHex(env, 'IP_RATE_LIMIT_HMAC_KEY', `ip:${ipAddress}`)
  const [identityCounts, ipCounts] = await Promise.all([
    readIdentityRequestCounts(env.DB, identity.channel, identityKey, now - OTP_WINDOW_MS),
    readIpRequestCounts(env.DB, ipKey, now - OTP_WINDOW_MS),
  ])

  if (identityCounts.latest_at !== null && now - identityCounts.latest_at < OTP_RESEND_MS) {
    return rateLimitedResponse(now, identityCounts.latest_at + OTP_RESEND_MS)
  }
  if (identityCounts.request_count >= OTP_MAX_PER_IDENTITY) {
    return rateLimitedResponse(now, identityCounts.oldest_at + OTP_WINDOW_MS)
  }
  if (ipCounts.request_count >= OTP_MAX_PER_IP) {
    return rateLimitedResponse(now, ipCounts.oldest_at + OTP_WINDOW_MS)
  }

  if (remoteMode) {
    let quota
    try {
      quota = await reserveEmailOtpDailySlot(env.DB, now)
    } catch {
      return errorResponse('otp_email_unavailable', 503, '邮箱验证码服务暂不可用，请稍后重试。')
    }
    if (!quota.reserved) return rateLimitedResponse(now, quota.resetAt)
  }

  const challengeId = crypto.randomUUID()
  const code = createOtpCode()
  const codeDigest = await hmacHex(
    env,
    'OTP_CODE_HMAC_KEY',
    `otp:${challengeId}:${identity.channel}:${identityKey}:${code}`,
  )
  const expiresAt = now + OTP_TTL_MS
  try {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE otp_challenges SET consumed_at = ?
         WHERE identity_type = ? AND identity_key = ? AND consumed_at IS NULL`,
      ).bind(now, identity.channel, identityKey),
      env.DB.prepare(
        `INSERT INTO otp_challenges
           (id, identity_type, identity_key, code_digest, request_ip_key, created_at, expires_at,
            attempt_count, purpose, target_account_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).bind(challengeId, identity.channel, identityKey, codeDigest, ipKey, now, expiresAt, purpose, targetAccountId),
      env.DB.prepare('DELETE FROM otp_challenges WHERE created_at < ?').bind(now - CHALLENGE_RETENTION_MS),
      env.DB.prepare(
        'DELETE FROM auth_sessions WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)',
      ).bind(now, now - SESSION_RETENTION_MS),
    ])
  } catch (error) {
    // The migration trigger repeats the limits atomically with the insert.
    // This second check turns a concurrency race into the same safe 429 response.
    const [latestIdentityCounts, latestIpCounts] = await Promise.all([
      readIdentityRequestCounts(env.DB, identity.channel, identityKey, now - OTP_WINDOW_MS),
      readIpRequestCounts(env.DB, ipKey, now - OTP_WINDOW_MS),
    ])
    if (latestIdentityCounts.latest_at !== null && now - latestIdentityCounts.latest_at < OTP_RESEND_MS) {
      return rateLimitedResponse(now, latestIdentityCounts.latest_at + OTP_RESEND_MS)
    }
    if (latestIdentityCounts.request_count >= OTP_MAX_PER_IDENTITY) {
      return rateLimitedResponse(now, latestIdentityCounts.oldest_at + OTP_WINDOW_MS)
    }
    if (latestIpCounts.request_count >= OTP_MAX_PER_IP) {
      return rateLimitedResponse(now, latestIpCounts.oldest_at + OTP_WINDOW_MS)
    }
    throw error
  }

  if (remoteMode) {
    try {
      await options.sendEmail({ recipient: identity.value, code, expiresAt })
    } catch {
      await env.DB.prepare(
        'UPDATE otp_challenges SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL',
      ).bind(Date.now(), challengeId).run()
      return errorResponse('otp_delivery_failed', 503, '邮箱验证码暂时发送失败，请稍后重试。')
    }
  }

  const result = {
    challengeId,
    expiresAt,
    resendAfterSeconds: OTP_RESEND_MS / 1000,
    delivery: localMode ? 'local-mock' : 'email',
    channel: identity.channel,
  }
  if (localMode && env.LOCAL_OTP_DEBUG === 'true') result.debugCode = code
  return jsonResponse(result, 200)
}

export async function verifyOtp(request, env, options = {}) {
  const localMode = env.CLOUD_SYNC_MODE === 'local'
  const remoteMode = env.CLOUD_SYNC_MODE === 'remote'
  if (!localMode && !remoteMode) {
    return errorResponse('sync_not_enabled', 503, '云同步服务尚未启用。')
  }
  const body = await readSmallJson(request)
  const identity = otpIdentity(body)
  const challengeId = body?.challengeId
  const code = body?.code
  const deviceId = body?.deviceId
  const platform = body?.platform === undefined ? 'unknown' : body.platform
  const purpose = options.purpose === 'link' ? 'link' : 'login'
  const targetAccountId = purpose === 'link' ? options.session?.accountId : null
  if (
    !identity ||
    !isUuid(challengeId) ||
    typeof code !== 'string' ||
    !/^\d{6}$/.test(code) ||
    (purpose === 'login' && !isUuid(deviceId))
  ) {
    return errorResponse('invalid_otp_request', 400, '验证码信息格式不正确。')
  }
  if (remoteMode && identity.channel !== 'email') {
    return errorResponse('otp_channel_unavailable', 503, '手机号验证码服务尚未配置。')
  }
  if (purpose === 'link' && !targetAccountId) {
    return errorResponse('unauthorized', 401, '登录会话无效或已过期。')
  }
  if (purpose === 'link') {
    const accountSource = await env.DB.prepare(
      'SELECT auth_source FROM cloud_accounts WHERE id = ?',
    ).bind(targetAccountId).first()
    if (accountSource?.auth_source === 'local_pairing') {
      return errorResponse('local_pairing_identity_unavailable', 409, '局域网配对账户不能绑定邮箱或手机号。')
    }
  }
  if (typeof platform !== 'string' || !PLATFORMS.has(platform)) {
    return errorResponse('invalid_device_platform', 400, '设备类型无效。')
  }

  const now = Date.now()
  const identityKey = await lookupIdentityKey(env, identity)
  const challenge = await env.DB.prepare(
    `SELECT id, identity_type, identity_key, code_digest, expires_at, attempt_count,
            consumed_at, purpose, target_account_id
     FROM otp_challenges WHERE id = ? AND identity_type = ? AND identity_key = ?`,
  )
    .bind(challengeId, identity.channel, identityKey)
    .first()
  if (
    !challenge ||
    challenge.purpose !== purpose ||
    (purpose === 'link' && challenge.target_account_id !== targetAccountId) ||
    challenge.consumed_at !== null ||
    challenge.expires_at <= now
  ) {
    return errorResponse('otp_invalid_or_expired', 401, '验证码无效或已过期，请重新获取。')
  }
  if (challenge.attempt_count >= OTP_MAX_ATTEMPTS) {
    return errorResponse('otp_attempts_exhausted', 429, '尝试次数已用完，请重新获取验证码。')
  }

  const expectedDigest = await hmacHex(
    env,
    'OTP_CODE_HMAC_KEY',
    `otp:${challenge.id}:${identity.channel}:${identityKey}:${code}`,
  )
  if (!secureHexEqual(expectedDigest, challenge.code_digest)) {
    await env.DB.prepare(
      `UPDATE otp_challenges
       SET attempt_count = attempt_count + 1,
           consumed_at = CASE WHEN attempt_count + 1 >= ? THEN ? ELSE consumed_at END
       WHERE id = ? AND identity_type = ? AND identity_key = ?
         AND consumed_at IS NULL AND expires_at > ? AND attempt_count < ?`,
    )
      .bind(OTP_MAX_ATTEMPTS, now, challenge.id, identity.channel, identityKey, now, OTP_MAX_ATTEMPTS)
      .run()
    return errorResponse('otp_invalid_or_expired', 401, '验证码无效或已过期，请重新获取。')
  }

  const consumed = await env.DB.prepare(
    `UPDATE otp_challenges SET consumed_at = ?
     WHERE id = ? AND identity_type = ? AND identity_key = ? AND purpose = ?
       AND consumed_at IS NULL AND expires_at > ? AND attempt_count < ?`,
  )
    .bind(now, challenge.id, identity.channel, identityKey, purpose, now, OTP_MAX_ATTEMPTS)
    .run()
  if (consumed.meta.changes !== 1) {
    return errorResponse('otp_invalid_or_expired', 401, '验证码无效或已过期，请重新获取。')
  }

  if (purpose === 'link') {
    const identityConflict = await env.DB.prepare(
      'SELECT account_id FROM cloud_account_identities WHERE identity_type = ? AND identity_key = ?',
    ).bind(identity.channel, identityKey).first()
    if (identityConflict && identityConflict.account_id !== targetAccountId) {
      return errorResponse('identity_already_linked', 409, '此邮箱或手机号已属于另一个账户，不能自动合并账户。')
    }
    const channelConflict = await env.DB.prepare(
      'SELECT identity_key FROM cloud_account_identities WHERE account_id = ? AND identity_type = ?',
    ).bind(targetAccountId, identity.channel).first()
    if (channelConflict && channelConflict.identity_key !== identityKey) {
      return errorResponse('identity_channel_already_bound', 409, '该账户已经绑定另一个此类登录方式。')
    }
    try {
      await env.DB.prepare(
        `INSERT INTO cloud_account_identities (account_id, identity_type, identity_key, created_at)
         VALUES (?, ?, ?, ?) ON CONFLICT(identity_type, identity_key) DO NOTHING`,
      ).bind(targetAccountId, identity.channel, identityKey, now).run()
    } catch {
      const channelClaim = await env.DB.prepare(
        'SELECT identity_key FROM cloud_account_identities WHERE account_id = ? AND identity_type = ?',
      ).bind(targetAccountId, identity.channel).first()
      if (channelClaim) {
        return errorResponse('identity_channel_already_bound', 409, '该账户已经绑定另一个此类登录方式。')
      }
      const owner = await env.DB.prepare(
        'SELECT account_id FROM cloud_account_identities WHERE identity_type = ? AND identity_key = ?',
      ).bind(identity.channel, identityKey).first()
      if (owner && owner.account_id !== targetAccountId) {
        return errorResponse('identity_already_linked', 409, '此邮箱或手机号已属于另一个账户，不能自动合并账户。')
      }
      throw new Error('AUTH_IDENTITY_LINK_FAILED')
    }
    const linked = await env.DB.prepare(
      'SELECT account_id FROM cloud_account_identities WHERE identity_type = ? AND identity_key = ?',
    ).bind(identity.channel, identityKey).first()
    if (!linked || linked.account_id !== targetAccountId) {
      return errorResponse('identity_already_linked', 409, '此邮箱或手机号已属于另一个账户，不能自动合并账户。')
    }
    return jsonResponse({ linked: true, channel: identity.channel })
  }

  const accountIdCandidate = crypto.randomUUID()
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO cloud_accounts (id, identity_type, identity_key, created_at, last_authenticated_at)
       SELECT ?, ?, ?, ?, ?
       WHERE NOT EXISTS (
         SELECT 1 FROM cloud_account_identities WHERE identity_type = ? AND identity_key = ?
       )
       ON CONFLICT(identity_key) DO NOTHING`,
    ).bind(accountIdCandidate, identity.channel, identityKey, now, now, identity.channel, identityKey),
    env.DB.prepare(
      `INSERT INTO cloud_account_identities (account_id, identity_type, identity_key, created_at)
       SELECT id, ?, ?, ? FROM cloud_accounts WHERE identity_type = ? AND identity_key = ?
       ON CONFLICT(identity_type, identity_key) DO NOTHING`,
    ).bind(identity.channel, identityKey, now, identity.channel, identityKey),
  ])
  const accountIdentity = await env.DB.prepare(
    'SELECT account_id FROM cloud_account_identities WHERE identity_type = ? AND identity_key = ?',
  ).bind(identity.channel, identityKey).first()
  if (!accountIdentity) throw new Error('AUTH_ACCOUNT_CREATE_FAILED')
  const accountId = accountIdentity.account_id
  await env.DB.prepare('UPDATE cloud_accounts SET last_authenticated_at = ? WHERE id = ?')
    .bind(now, accountId)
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
    ).bind(accountId, deviceId, name, platform, now, now),
    env.DB.prepare(
      `INSERT INTO auth_sessions
         (id, account_id, device_id, token_hash, created_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    ).bind(sessionId, accountId, deviceId, tokenHash, now, expiresAt),
    env.DB.prepare(
      `UPDATE cloud_accounts SET primary_device_id = COALESCE(primary_device_id, ?)
       WHERE id = ?`,
    ).bind(deviceId, accountId),
  ])

  return jsonResponse({
    accountId,
    deviceId,
    accessToken,
    expiresAt,
    deviceName: name,
    platform,
  })
}

export async function verifyLocalPairing(request, env) {
  if (env.CLOUD_SYNC_MODE !== 'local' || typeof env.LOCAL_PAIRING?.consume !== 'function') {
    return errorResponse('not_found', 404, '接口不存在。')
  }
  const body = await readSmallJson(request)
  const pairingCode = body?.pairingCode
  const deviceId = body?.deviceId
  const platform = body?.platform === undefined ? 'unknown' : body.platform
  if (
    typeof pairingCode !== 'string' || !/^\d{8}$/.test(pairingCode) ||
    !isUuid(deviceId) || typeof platform !== 'string' || !PLATFORMS.has(platform)
  ) {
    return errorResponse('invalid_local_pairing_request', 400, '局域网配对信息格式不正确。')
  }

  const peerAddress = request.headers.get('x-local-peer-address') || 'unknown'
  if (!env.LOCAL_PAIRING.consume(pairingCode, peerAddress)) {
    return errorResponse('local_pairing_code_invalid', 401, '配对码无效、已过期或尝试次数过多。')
  }

  const now = Date.now()
  let account = await env.DB.prepare(
    "SELECT id FROM cloud_accounts WHERE auth_source = 'local_pairing' LIMIT 1",
  ).first()
  if (!account) {
    const accountId = crypto.randomUUID()
    const identityKey = await sha256Hex(`local-pairing:${crypto.randomUUID()}`)
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO cloud_accounts
             (id, identity_type, identity_key, created_at, last_authenticated_at, auth_source)
           VALUES (?, 'email', ?, ?, ?, 'local_pairing')`,
        ).bind(accountId, identityKey, now, now),
        env.DB.prepare(
          `INSERT INTO cloud_account_identities (account_id, identity_type, identity_key, created_at)
           VALUES (?, 'email', ?, ?)`
        ).bind(accountId, identityKey, now),
      ])
    } catch (error) {
      // A second first-time pairing can race after a new code is generated.
      account = await env.DB.prepare(
        "SELECT id FROM cloud_accounts WHERE auth_source = 'local_pairing' LIMIT 1",
      ).first()
      if (!account) throw error
    }
    account ??= await env.DB.prepare(
      "SELECT id FROM cloud_accounts WHERE auth_source = 'local_pairing' LIMIT 1",
    ).first()
  }
  if (!account?.id) throw new Error('LOCAL_PAIRING_ACCOUNT_CREATE_FAILED')

  const accountId = account.id
  const name = deviceName(body.deviceName)
  const sessionId = crypto.randomUUID()
  const accessToken = createSessionToken()
  const tokenHash = await sha256Hex(accessToken)
  const expiresAt = now + SESSION_TTL_MS
  await env.DB.batch([
    env.DB.prepare('UPDATE cloud_accounts SET last_authenticated_at = ? WHERE id = ?')
      .bind(now, accountId),
    env.DB.prepare(
      `INSERT INTO cloud_devices
         (account_id, device_id, device_name, platform, first_seen_at, last_seen_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)
       ON CONFLICT(account_id, device_id) DO UPDATE SET
         device_name = excluded.device_name,
         platform = excluded.platform,
         last_seen_at = excluded.last_seen_at,
         revoked_at = NULL`,
    ).bind(accountId, deviceId, name, platform, now, now),
    env.DB.prepare(
      `INSERT INTO auth_sessions (id, account_id, device_id, token_hash, created_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    ).bind(sessionId, accountId, deviceId, tokenHash, now, expiresAt),
    env.DB.prepare('UPDATE cloud_accounts SET primary_device_id = COALESCE(primary_device_id, ?) WHERE id = ?')
      .bind(deviceId, accountId),
  ])

  return jsonResponse({ accountId, deviceId, accessToken, expiresAt, deviceName: name, platform })
}

export async function listAccountIdentities(env, session) {
  const account = await env.DB.prepare('SELECT auth_source FROM cloud_accounts WHERE id = ?')
    .bind(session.accountId).first()
  if (account?.auth_source === 'local_pairing') return jsonResponse({ identities: [] })
  const result = await env.DB.prepare(
    `SELECT i.identity_type, i.created_at,
            CASE WHEN a.identity_type = i.identity_type AND a.identity_key = i.identity_key THEN 1 ELSE 0 END AS is_primary
     FROM cloud_account_identities i
     JOIN cloud_accounts a ON a.id = i.account_id
     WHERE i.account_id = ? ORDER BY i.identity_type`,
  ).bind(session.accountId).all()
  return jsonResponse({
    identities: result.results.map((item) => ({
      channel: item.identity_type,
      createdAt: item.created_at,
      isPrimary: item.is_primary === 1,
    })),
  })
}

function bearerToken(request) {
  const header = request.headers.get('authorization') || ''
  const match = /^Bearer ([A-Za-z0-9._~-]{20,512})$/.exec(header)
  return match?.[1] ?? null
}

export async function findOtpSession(request, env) {
  if (env.CLOUD_SYNC_MODE !== 'local' && env.CLOUD_SYNC_MODE !== 'remote') return null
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
