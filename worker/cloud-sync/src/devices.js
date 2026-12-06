function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function errorResponse(code, status, message, extra = {}) {
  return jsonResponse({ error: { code, message, ...extra } }, status)
}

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
     WHERE id = ? AND source_epoch = ? AND revision = ?`,
  ).bind(session.deviceId, session.accountId, body.expectedSourceEpoch, body.expectedRevision).run()
  if (result.meta.changes !== 1) {
    const current = await accountState(env, session.accountId)
    return errorResponse('source_state_changed', 409, '账户主源或远端版本已变化，请重新比较后再操作。', {
      primaryDeviceId: current?.primary_device_id ?? null,
      sourceEpoch: current?.source_epoch ?? null,
      revision: current?.revision ?? null,
    })
  }
  return listDevices(env, session)
}
