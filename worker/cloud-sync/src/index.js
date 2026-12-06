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
import { downloadSnapshot, getSnapshotManifest, listSnapshots } from './snapshots.js'

const encoder = new TextEncoder()

async function tokenMatches(provided, expected) {
  if (!provided || !expected) return false
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  return crypto.subtle.timingSafeEqual(providedHash, expectedHash)
}

async function getLocalSession(request, env) {
  if (env.CLOUD_SYNC_MODE !== 'local' || !env.LOCAL_DEV_TOKEN) return null
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer (.+)$/.exec(header)
  if (!match || !(await tokenMatches(match[1], env.LOCAL_DEV_TOKEN))) return null
  return { accountId: 'local-pilot-account', deviceId: 'local-pilot-device' }
}

function routeNotFound() {
  return jsonResponse({ error: { code: 'not_found', message: '接口不存在。' } }, 404)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, mode: env.CLOUD_SYNC_MODE === 'local' ? 'local' : 'disabled' })
    }

    // Remote calls stay closed until the phone OTP session issuer is implemented.
    if (env.CLOUD_SYNC_MODE !== 'local') {
      return jsonResponse({ error: { code: 'sync_not_enabled', message: '云同步服务尚未启用。' } }, 503)
    }
    const session = await getLocalSession(request, env)
    if (!session) return jsonResponse({ error: { code: 'unauthorized', message: '本地试点令牌无效。' } }, 401)

    try {
      if (request.method === 'GET' && url.pathname === '/v1/quota') return await getQuota(env)
      if (request.method === 'GET' && url.pathname === '/v1/snapshots') return await listSnapshots(env, session)
      if (request.method === 'POST' && url.pathname === '/v1/uploads') return await startUpload(request, env, session)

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
  },

  async scheduled(_controller, env) {
    try {
      if (env.CLOUD_SYNC_MODE === 'local') await cleanupExpiredUploads(env)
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
