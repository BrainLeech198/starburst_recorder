import { consumeStorageOperation } from './quota.js'
import { getSnapshotStorage } from './objectStorage.js'

const encoder = new TextEncoder()
const MAX_SNAPSHOT_LIST = 100

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function errorResponse(code, status, message) {
  return jsonResponse({ error: { code, message } }, status)
}

function isSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('')
}

async function countStorageRead(env) {
  try {
    return await consumeStorageOperation(env.DB, 'read')
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'storage_usage_counter_failed',
        operationType: 'read',
        error: error instanceof Error ? error.name : 'unknown',
      }),
    )
    throw new Error('USAGE_COUNTER_UNAVAILABLE', { cause: error })
  }
}

async function findCompletedSnapshot(db, snapshotId, accountId) {
  return db
    .prepare(
      `SELECT id, account_id, slot, object_key, expected_bytes, part_size, part_count,
              part_hashes_json, manifest_sha256, object_etag, created_at, completed_at
       FROM snapshot_uploads
       WHERE id = ? AND account_id = ? AND status = 'completed'`,
    )
    .bind(snapshotId, accountId)
    .first()
}

function parsePartHashes(snapshot) {
  let hashes
  try {
    hashes = JSON.parse(snapshot.part_hashes_json)
  } catch {
    return null
  }
  if (
    !Array.isArray(hashes) ||
    hashes.length !== snapshot.part_count ||
    !hashes.every(isSha256) ||
    !Number.isSafeInteger(snapshot.expected_bytes) ||
    !Number.isSafeInteger(snapshot.part_size) ||
    snapshot.part_size <= 0 ||
    Math.ceil(snapshot.expected_bytes / snapshot.part_size) !== snapshot.part_count
  ) {
    return null
  }
  return hashes
}

async function validatedManifest(snapshot) {
  const partHashes = parsePartHashes(snapshot)
  if (!partHashes) return null
  const manifest = JSON.stringify({
    version: 1,
    byteLength: snapshot.expected_bytes,
    partSize: snapshot.part_size,
    partHashes,
  })
  if ((await sha256Hex(encoder.encode(manifest))) !== snapshot.manifest_sha256) return null
  return partHashes
}

export async function listSnapshots(env, session) {
  const result = await env.DB.prepare(
    `SELECT id, slot, expected_bytes, manifest_sha256, created_at, completed_at
     FROM snapshot_uploads
     WHERE account_id = ? AND status = 'completed'
     ORDER BY completed_at DESC, id DESC
     LIMIT ?`,
  )
    .bind(session.accountId, MAX_SNAPSHOT_LIST)
    .all()

  return jsonResponse({
    snapshots: (result.results ?? []).map((snapshot) => ({
      snapshotId: snapshot.id,
      slot: snapshot.slot,
      byteLength: snapshot.expected_bytes,
      manifestSha256: snapshot.manifest_sha256,
      createdAt: snapshot.created_at,
      completedAt: snapshot.completed_at,
    })),
  })
}

export async function getSnapshotManifest(env, session, snapshotId) {
  const snapshot = await findCompletedSnapshot(env.DB, snapshotId, session.accountId)
  if (!snapshot) return errorResponse('snapshot_not_found', 404, '备份不存在或尚未完成。')
  const partSha256 = await validatedManifest(snapshot)
  if (!partSha256) return errorResponse('snapshot_manifest_invalid', 503, '备份校验清单不可用；本机和其他备份未改变。')

  return jsonResponse({
    snapshotId: snapshot.id,
    slot: snapshot.slot,
    byteLength: snapshot.expected_bytes,
    partSize: snapshot.part_size,
    partCount: snapshot.part_count,
    partSha256,
    manifestSha256: snapshot.manifest_sha256,
    etag: snapshot.object_etag,
    createdAt: snapshot.created_at,
    completedAt: snapshot.completed_at,
  })
}

function completedObjectMatches(object, snapshot) {
  return Boolean(
    object &&
      object.body &&
      object.size === snapshot.expected_bytes &&
      typeof object.httpEtag === 'string' &&
      object.httpEtag.length > 0 &&
      object.httpEtag === snapshot.object_etag &&
      object.customMetadata?.manifestSha256 === snapshot.manifest_sha256 &&
      object.customMetadata?.expectedBytes === String(snapshot.expected_bytes) &&
      object.customMetadata?.uploadId === snapshot.id,
  )
}

async function cancelStream(body) {
  if (!body) return
  try {
    await body.cancel()
  } catch {
    // Keep the integrity error as the public result.
  }
}

export async function downloadSnapshot(env, session, snapshotId) {
  const snapshot = await findCompletedSnapshot(env.DB, snapshotId, session.accountId)
  if (!snapshot) return errorResponse('snapshot_not_found', 404, '备份不存在或尚未完成。')
  if (!(await validatedManifest(snapshot))) {
    return errorResponse('snapshot_manifest_invalid', 503, '备份校验清单不可用；本机和其他备份未改变。')
  }
  if (!(await countStorageRead(env))) {
    return errorResponse('cloud_quota_reached', 429, '云端额度已到保守上限；本机数据不受影响。')
  }

  const object = await getSnapshotStorage(env).get(snapshot.object_key)
  if (!object) return errorResponse('snapshot_unavailable', 503, '云端备份暂时无法读取；本机数据未改变。')
  if (!completedObjectMatches(object, snapshot)) {
    await cancelStream(object.body)
    return errorResponse('snapshot_validation_failed', 503, '云端备份与索引不符；已停止下载，本机数据未改变。')
  }

  return new Response(object.body, {
    status: 200,
    headers: {
      'content-type': 'application/zip',
      'content-length': String(snapshot.expected_bytes),
      'content-disposition': `attachment; filename="starburst-snapshot-${snapshot.id}.zip"`,
      'cache-control': 'no-store',
      etag: object.httpEtag,
      'x-snapshot-id': snapshot.id,
      'x-manifest-sha256': snapshot.manifest_sha256,
    },
  })
}
