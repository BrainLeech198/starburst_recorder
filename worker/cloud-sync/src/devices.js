function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function errorResponse(code, status, message, extra = {}) {
  return jsonResponse({ error: { code, message, ...extra } }, status)
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function readJson(request) {
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null && Number(contentLength) > 4096) return null
  const text = await request.text()
  if (new TextEncoder().encode(text).byteLength > 4096) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function accountState(env, accountId) {
  return env.DB.prepare(
    `SELECT id, primary_device_id, source_epoch, revision
     FROM cloud_accounts WHERE id = ?`,
  ).bind(accountId).first()
}

function publicState(account, devices) {
  return {
    primaryDeviceId: account.primary_device_id,
    sourceEpoch: account.source_epoch,
    revision: account.revision,
    devices: devices.map((device) => ({
      deviceId: device.device_id,
      deviceName: device.device_name,
      platform: device.platform,
      firstSeenAt: device.first_seen_at,
      lastSeenAt: device.last_seen_at,
      revokedAt: device.revoked_at,
      isPrimary: device.device_id === account.primary_device_id,
    })),
  }
}

export async function listDevices(env, session) {
  const account = await accountState(env, session.accountId)
  if (!account) return errorResponse('account_not_found', 404, '账户不存在。')
  const { results } = await env.DB.prepare(
    `SELECT device_id, device_name, platform, first_seen_at, last_seen_at, revoked_at
     FROM cloud_devices WHERE account_id = ? ORDER BY revoked_at IS NOT NULL, last_seen_at DESC`,
  ).bind(session.accountId).all()
  return jsonResponse(publicState(account, results ?? []))
}

/** Revoke another non-primary device while preserving its row for the device history. */
export async function revokeDevice(env, session, targetDeviceId) {
  if (!UUID_PATTERN.test(targetDeviceId)) {
    return errorResponse('invalid_device_id', 400, '设备标识无效。')
  }
  if (targetDeviceId === session.deviceId) {
    return errorResponse('cannot_revoke_current_device', 409, '不能撤销当前设备，请使用退出登录。')
  }

  const account = await accountState(env, session.accountId)
  if (!account) return errorResponse('account_not_found', 404, '账户不存在。')
  const device = await env.DB.prepare(
    `SELECT device_id, revoked_at FROM cloud_devices
     WHERE account_id = ? AND device_id = ?`,
  ).bind(session.accountId, targetDeviceId).first()
  if (!device) return errorResponse('device_not_found', 404, '设备不存在。')
  if (account.primary_device_id === targetDeviceId) {
    return errorResponse('primary_device_cannot_be_revoked', 409, '请先在其他设备完成比较与同步，再切换主源。')
  }

  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE cloud_devices SET revoked_at = COALESCE(revoked_at, ?)
       WHERE account_id = ? AND device_id = ? AND revoked_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM cloud_accounts WHERE id = ? AND primary_device_id = ?
         )`,
    ).bind(now, session.accountId, targetDeviceId, session.accountId, targetDeviceId),
    env.DB.prepare(
      `UPDATE auth_sessions SET revoked_at = COALESCE(revoked_at, ?)
       WHERE account_id = ? AND device_id = ? AND revoked_at IS NULL
         AND EXISTS (
           SELECT 1 FROM cloud_devices
           WHERE account_id = ? AND device_id = ? AND revoked_at IS NOT NULL
         )
         AND NOT EXISTS (
           SELECT 1 FROM cloud_accounts WHERE id = ? AND primary_device_id = ?
         )`,
    ).bind(now, session.accountId, targetDeviceId, session.accountId, targetDeviceId, session.accountId, targetDeviceId),
  ])

  // Re-read after the atomic batch so a concurrent primary handoff cannot be
  // mistaken for a successful revocation.
  const [currentAccount, currentDevice] = await Promise.all([
    accountState(env, session.accountId),
    env.DB.prepare(
      `SELECT device_id, revoked_at FROM cloud_devices
       WHERE account_id = ? AND device_id = ?`,
    ).bind(session.accountId, targetDeviceId).first(),
  ])
  if (!currentDevice) return errorResponse('device_not_found', 404, '设备不存在。')
  if (currentAccount?.primary_device_id === targetDeviceId) {
    return errorResponse('primary_device_cannot_be_revoked', 409, '请先在其他设备完成比较与同步，再切换主源。')
  }
  if (currentDevice.revoked_at === null) {
    return errorResponse('device_state_changed', 409, '设备状态已变化，请刷新设备列表后重试。')
  }
  return listDevices(env, session)
}

/** Promote only the authenticated device, and only against the source state the user reviewed. */
export async function becomePrimary(request, env, session) {
  const body = await readJson(request)
  if (
    !Number.isSafeInteger(body?.expectedSourceEpoch) || body.expectedSourceEpoch < 1 ||
    !Number.isSafeInteger(body?.expectedRevision) || body.expectedRevision < 0
  ) {
    return errorResponse('invalid_source_state', 400, '主源版本信息无效。')
  }

  const account = await accountState(env, session.accountId)
  if (!account) return errorResponse('account_not_found', 404, '账户不存在。')
  if (
    account.source_epoch !== body.expectedSourceEpoch ||
    account.revision !== body.expectedRevision
  ) {
    return errorResponse('source_state_changed', 409, '账户主源或远端版本已变化，请重新比较后再操作。', {
      primaryDeviceId: account.primary_device_id,
      sourceEpoch: account.source_epoch,
      revision: account.revision,
    })
  }
  if (account.primary_device_id === session.deviceId) {
    const listed = await listDevices(env, session)
    return listed
  }

  const result = await env.DB.prepare(
    `UPDATE cloud_accounts
     SET primary_device_id = ?, source_epoch = source_epoch + 1
     WHERE id = ? AND source_epoch = ? AND revision = ?
       AND EXISTS (
         SELECT 1 FROM cloud_devices
         WHERE account_id = ? AND device_id = ? AND revoked_at IS NULL
       )`,
  ).bind(
    session.deviceId,
    session.accountId,
    body.expectedSourceEpoch,
    body.expectedRevision,
    session.accountId,
    session.deviceId,
  ).run()
  if (result.meta.changes !== 1) {
    const [current, device] = await Promise.all([
      accountState(env, session.accountId),
      env.DB.prepare(
        `SELECT device_id, revoked_at FROM cloud_devices
         WHERE account_id = ? AND device_id = ?`,
      ).bind(session.accountId, session.deviceId).first(),
    ])
    if (!device || device.revoked_at !== null) {
      return errorResponse('device_revoked', 401, '此设备已撤销，请重新登录。')
    }
    return errorResponse('source_state_changed', 409, '账户主源或远端版本已变化，请重新比较后再操作。', {
      primaryDeviceId: current?.primary_device_id ?? null,
      sourceEpoch: current?.source_epoch ?? null,
      revision: current?.revision ?? null,
    })
  }
  return listDevices(env, session)
}
