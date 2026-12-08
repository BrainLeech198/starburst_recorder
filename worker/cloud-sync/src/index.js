import {
  abortUpload,
  cleanupExpiredUploads,
  completeUpload,
  getQuota,
  getUpload,
  jsonResponse,
  startUpload,
  uploadPart,
} from './uploads.js'
import {
  downloadSnapshot,
  downloadTrashedSnapshot,
  cleanupExpiredSnapshots,
  getSnapshotManifest,
  getTrashedSnapshotManifest,
  listSnapshots,
  listTrashSnapshots,
  downloadChangeBatch,
  getChangeBatchManifest,
} from './snapshots.js'
import { listChangeBatches } from './syncBatches.js'
import {
  createScheduledRecoveryPoints,
  getRecoveryPointManifest,
  listRecoveryPointBatches,
  listRecoveryPoints,
} from './recoveryPoints.js'
import { becomePrimary, listDevices, revokeDevice } from './devices.js'
import {
  currentSessionResponse,
  findOtpSession,
  listAccountIdentities,
  requestOtp,
  revokeSession,
  verifyLocalPairing,
  verifyOtp,
} from './auth.js'
import { createSmtpOtpSender, isSmtpOtpConfigured } from './emailDelivery.js'

const encoder = new TextEncoder()
const sendSmtpOtp = createSmtpOtpSender(async (address, options) => {
  const { connect } = await import('cloudflare:sockets')
  return connect(address, options)
})
const CORS_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE'])
const CORS_HEADERS = new Set(['authorization', 'content-type', 'x-chunk-sha256'])

function getCorsHeaders(request, env) {
  const origin = request.headers.get('origin')
  if (!origin) return undefined
  const allowedOrigins = String(env.APP_ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  if (!allowedOrigins.includes(origin)) return null

  return new Headers({
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, PUT, DELETE',
    'access-control-allow-headers': 'Authorization, Content-Type, X-Chunk-SHA256',
    'access-control-expose-headers': 'ETag, X-Snapshot-Id, X-Manifest-Sha256',
    'access-control-max-age': '600',
    vary: 'Origin',
  })
}

function allowedPreflight(request) {
  const method = request.headers.get('access-control-request-method')?.toUpperCase()
  if (!method || !CORS_METHODS.has(method)) return false
  const requestedHeaders = (request.headers.get('access-control-request-headers') || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  return requestedHeaders.every((header) => CORS_HEADERS.has(header))
}

function applyCorsHeaders(response, corsHeaders) {
  if (!corsHeaders) return response
  const headers = new Headers(response.headers)
  for (const [name, value] of corsHeaders) {
    if (name !== 'vary') headers.set(name, value)
  }
  const existingVary = headers.get('vary')
  if (existingVary !== '*') {
    const varyValues = (existingVary || '').split(',').map((value) => value.trim()).filter(Boolean)
    if (!varyValues.some((value) => value.toLowerCase() === 'origin')) varyValues.push('Origin')
    headers.set('vary', varyValues.join(', '))
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

async function tokenMatches(provided, expected) {
  if (!provided || !expected) return false
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const providedBytes = new Uint8Array(providedHash)
  const expectedBytes = new Uint8Array(expectedHash)
  let mismatch = 0
  for (let index = 0; index < providedBytes.length; index += 1) {
    mismatch |= providedBytes[index] ^ expectedBytes[index]
  }
  return mismatch === 0
}

async function getLocalSession(request, env) {
  if (env.CLOUD_SYNC_MODE !== 'local' || !env.LOCAL_DEV_TOKEN) return null
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer (.+)$/.exec(header)
  if (!match || !(await tokenMatches(match[1], env.LOCAL_DEV_TOKEN))) return null
  return { accountId: 'local-pilot-account', deviceId: 'local-pilot-device' }
}

async function getAuthenticatedLocalSession(request, env) {
  const otpSession = await findOtpSession(request, env)
  if (otpSession) return otpSession
  return getLocalSession(request, env)
}

function unauthorizedResponse() {
  return jsonResponse({ error: { code: 'unauthorized', message: '登录会话无效或已过期。' } }, 401)
}

function routeNotFound() {
  return jsonResponse({ error: { code: 'not_found', message: '接口不存在。' } }, 404)
}

function emailOtpSender(env) {
  if (!isSmtpOtpConfigured(env)) return undefined
  return (message) => sendSmtpOtp(env, message)
}

async function handleRequest(request, env) {
  const url = new URL(request.url)
  if (request.method === 'GET' && url.pathname === '/health') {
    return jsonResponse({ ok: true, mode: env.CLOUD_SYNC_MODE === 'local' ? 'local' : 'disabled' })
  }

  // Keep the remote surface closed until production migrations, session security,
  // storage setup, and the user-facing rollout are reviewed together.
  if (env.CLOUD_SYNC_MODE !== 'local') {
    return jsonResponse({ error: { code: 'sync_not_enabled', message: '云同步服务尚未启用。' } }, 503)
  }

  try {
    if (request.method === 'POST' && url.pathname === '/v1/local/pair') {
      return await verifyLocalPairing(request, env)
    }
    if (request.method === 'POST' && url.pathname === '/v1/auth/otp/request') {
      return await requestOtp(request, env, { sendEmail: emailOtpSender(env) })
    }
    if (request.method === 'POST' && url.pathname === '/v1/auth/otp/verify') return await verifyOtp(request, env)

    const session = await getAuthenticatedLocalSession(request, env)
    if (!session) return unauthorizedResponse()
    if (request.method === 'GET' && url.pathname === '/v1/auth/session') {
      return currentSessionResponse(session)
    }
    if (request.method === 'POST' && url.pathname === '/v1/auth/logout') {
      return await revokeSession(env, session)
    }
    if (request.method === 'GET' && url.pathname === '/v1/auth/identities') {
      return await listAccountIdentities(env, session)
    }
    if (request.method === 'POST' && url.pathname === '/v1/auth/identities/link/request') {
      return await requestOtp(request, env, { purpose: 'link', session, sendEmail: emailOtpSender(env) })
    }
    if (request.method === 'POST' && url.pathname === '/v1/auth/identities/link/verify') {
      return await verifyOtp(request, env, { purpose: 'link', session })
    }

    if (request.method === 'GET' && url.pathname === '/v1/devices') return await listDevices(env, session)
    if (request.method === 'POST' && url.pathname === '/v1/devices/primary') {
      return await becomePrimary(request, env, session)
    }
    const deviceRevokeRoute = /^\/v1\/devices\/([^/]+)\/revoke$/.exec(url.pathname)
    if (request.method === 'POST' && deviceRevokeRoute) {
      return await revokeDevice(env, session, deviceRevokeRoute[1])
    }

    if (request.method === 'GET' && url.pathname === '/v1/quota') return await getQuota(env)
    if (request.method === 'GET' && url.pathname === '/v1/snapshots') return await listSnapshots(env, session)
    if (request.method === 'GET' && url.pathname === '/v1/snapshots/trash') return await listTrashSnapshots(env, session)
    if (request.method === 'GET' && url.pathname === '/v1/recovery-points') return await listRecoveryPoints(env, session)
    if (request.method === 'POST' && url.pathname === '/v1/uploads') return await startUpload(request, env, session)
    if (request.method === 'POST' && url.pathname === '/v1/sync/batches/uploads') {
      return await startUpload(request, env, session, 'changes')
    }
    if (request.method === 'GET' && url.pathname === '/v1/sync/batches') {
      const rawRevision = url.searchParams.get('afterRevision')
      const afterRevision = rawRevision === null || !/^\d+$/.test(rawRevision) ? Number.NaN : Number(rawRevision)
      return await listChangeBatches(env, session, afterRevision)
    }

    const recoveryPointBatchesRoute = /^\/v1\/recovery-points\/([0-9a-f-]+)\/batches$/.exec(url.pathname)
    if (recoveryPointBatchesRoute && request.method === 'GET') {
      const rawRevision = url.searchParams.get('afterRevision')
      const afterRevision = rawRevision === null || !/^\d+$/.test(rawRevision) ? Number.NaN : Number(rawRevision)
      return await listRecoveryPointBatches(env, session, recoveryPointBatchesRoute[1], afterRevision)
    }
    const recoveryPointRoute = /^\/v1\/recovery-points\/([0-9a-f-]+)$/.exec(url.pathname)
    if (recoveryPointRoute && request.method === 'GET') {
      return await getRecoveryPointManifest(env, session, recoveryPointRoute[1])
    }

    const batchDownloadRoute = /^\/v1\/sync\/batches\/([0-9a-f-]+)\/download$/.exec(url.pathname)
    if (batchDownloadRoute && request.method === 'GET') {
      return await downloadChangeBatch(env, session, batchDownloadRoute[1])
    }
    const batchRoute = /^\/v1\/sync\/batches\/([0-9a-f-]+)$/.exec(url.pathname)
    if (batchRoute && request.method === 'GET') {
      return await getChangeBatchManifest(env, session, batchRoute[1])
    }

    const trashDownloadRoute = /^\/v1\/snapshots\/trash\/([0-9a-f-]+)\/download$/.exec(url.pathname)
    if (trashDownloadRoute && request.method === 'GET') {
      return await downloadTrashedSnapshot(env, session, trashDownloadRoute[1])
    }

    const trashSnapshotRoute = /^\/v1\/snapshots\/trash\/([0-9a-f-]+)$/.exec(url.pathname)
    if (trashSnapshotRoute && request.method === 'GET') {
      return await getTrashedSnapshotManifest(env, session, trashSnapshotRoute[1])
    }

    const snapshotDownloadRoute = /^\/v1\/snapshots\/([0-9a-f-]+)\/download$/.exec(url.pathname)
    if (snapshotDownloadRoute && request.method === 'GET') {
      return await downloadSnapshot(env, session, snapshotDownloadRoute[1])
    }

    const snapshotRoute = /^\/v1\/snapshots\/([0-9a-f-]+)$/.exec(url.pathname)
    if (snapshotRoute && request.method === 'GET') {
      return await getSnapshotManifest(env, session, snapshotRoute[1])
    }

    const partRoute = /^\/v1\/uploads\/([0-9a-f-]+)\/parts\/(\d+)$/.exec(url.pathname)
    if (partRoute && request.method === 'PUT') {
      return await uploadPart(request, env, session, partRoute[1], Number(partRoute[2]))
    }

    const completeRoute = /^\/v1\/uploads\/([0-9a-f-]+)\/complete$/.exec(url.pathname)
    if (completeRoute && request.method === 'POST') {
      return await completeUpload(env, session, completeRoute[1])
    }

    const uploadRoute = /^\/v1\/uploads\/([0-9a-f-]+)$/.exec(url.pathname)
    if (!uploadRoute) return routeNotFound()
    const uploadId = uploadRoute[1]
    if (request.method === 'GET') return await getUpload(env, session, uploadId)
    if (request.method === 'DELETE') return await abortUpload(env, session, uploadId)
    return routeNotFound()
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cloud_sync_request_failed',
        path: url.pathname,
        error: error instanceof Error ? error.name : 'unknown',
      }),
    )
    return jsonResponse({ error: { code: 'temporary_failure', message: '云端暂时不可用，本机数据未改变。' } }, 503)
  }
}

export default {
  async fetch(request, env) {
    const corsHeaders = getCorsHeaders(request, env)
    if (request.headers.has('origin') && corsHeaders === null) {
      return jsonResponse({ error: { code: 'origin_not_allowed', message: '请求来源不在允许列表中。' } }, 403)
    }
    if (request.method === 'OPTIONS') {
      if (!corsHeaders || !allowedPreflight(request)) {
        return jsonResponse({ error: { code: 'preflight_not_allowed', message: '跨域预检请求不被允许。' } }, 403)
      }
      return new Response(null, { status: 204, headers: corsHeaders })
    }
    return applyCorsHeaders(await handleRequest(request, env), corsHeaders)
  },

  async scheduled(controller, env) {
    if (env.CLOUD_SYNC_MODE !== 'local' && env.CLOUD_SYNC_MODE !== 'remote') return
    if (Number.isSafeInteger(controller?.scheduledTime)) {
      try {
        await createScheduledRecoveryPoints(env, controller.scheduledTime)
      } catch (error) {
        console.error(JSON.stringify({
          event: 'cloud_sync_recovery_point_failed',
          error: error instanceof Error ? error.name : 'unknown',
        }))
      }
    }
    try {
      await cleanupExpiredUploads(env)
      await cleanupExpiredSnapshots(env)
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'cloud_sync_cleanup_failed',
          error: error instanceof Error ? error.name : 'unknown',
        }),
      )
    }
  },
}
