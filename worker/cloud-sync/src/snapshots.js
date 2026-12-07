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

async function findCompletedSnapshot(db, snapshotId, accountId, archiveKind = 'snapshot') {
  return db
    .prepare(
      `SELECT id, account_id, slot, object_key, expected_bytes, part_size, part_count,
              part_hashes_json, manifest_sha256, object_etag, object_version_id, created_at, completed_at,
              source_epoch, committed_revision
       FROM snapshot_uploads
       WHERE id = ? AND account_id = ? AND status = 'completed'
         AND purged_at IS NULL AND purging_at IS NULL AND archive_kind = ?
         AND (
           (archive_kind = 'snapshot' AND (
             replaced_at IS NULL OR EXISTS (
               SELECT 1 FROM cloud_recovery_points p
               WHERE p.account_id = snapshot_uploads.account_id
                 AND p.baseline_snapshot_id = snapshot_uploads.id
             )
           )) OR
           (archive_kind = 'changes' AND EXISTS (
             SELECT 1 FROM cloud_change_batches b
             WHERE b.upload_id = snapshot_uploads.id AND b.account_id = snapshot_uploads.account_id
               AND b.purged_at IS NULL AND b.purging_at IS NULL
               AND (b.retired_at IS NULL OR EXISTS (
                 SELECT 1 FROM cloud_recovery_points p
                 WHERE p.account_id = b.account_id AND p.source_epoch = b.source_epoch
                   AND b.revision > p.base_revision AND b.revision <= p.target_revision
               ))
           ))
         )`,
    )
    .bind(snapshotId, accountId, archiveKind)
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
    `SELECT id, slot, expected_bytes, manifest_sha256, created_at, completed_at,
            source_epoch, committed_revision
     FROM snapshot_uploads
     WHERE account_id = ? AND status = 'completed'
       AND replaced_at IS NULL AND purged_at IS NULL AND archive_kind = 'snapshot'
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
      sourceEpoch: snapshot.source_epoch,
      revision: snapshot.committed_revision,
      createdAt: snapshot.created_at,
      completedAt: snapshot.completed_at,
    })),
  })
}

export async function listTrashSnapshots(env, session) {
  const result = await env.DB.prepare(
    `SELECT id, slot, expected_bytes, manifest_sha256, created_at, completed_at, replaced_at, trash_until,
            source_epoch, committed_revision
     FROM snapshot_uploads
     WHERE account_id = ? AND status = 'completed' AND archive_kind = 'snapshot' AND replaced_at IS NOT NULL
       AND purged_at IS NULL AND purging_at IS NULL AND trash_until > ?
     ORDER BY replaced_at DESC, id DESC LIMIT ?`,
  ).bind(session.accountId, Date.now(), MAX_SNAPSHOT_LIST).all()
  return jsonResponse({
    snapshots: (result.results ?? []).map((snapshot) => ({
      snapshotId: snapshot.id,
      slot: snapshot.slot,
      byteLength: snapshot.expected_bytes,
      manifestSha256: snapshot.manifest_sha256,
      sourceEpoch: snapshot.source_epoch,
      revision: snapshot.committed_revision,
      completedAt: snapshot.completed_at,
      trashedAt: snapshot.replaced_at,
      expiresAt: snapshot.trash_until,
    })),
  })
}

async function findTrashedSnapshot(db, snapshotId, accountId) {
  return db.prepare(
    `SELECT id, account_id, slot, object_key, expected_bytes, part_size, part_count,
            part_hashes_json, manifest_sha256, object_etag, object_version_id, created_at, completed_at,
            source_epoch, committed_revision
     FROM snapshot_uploads
     WHERE id = ? AND account_id = ? AND status = 'completed'
       AND archive_kind = 'snapshot' AND replaced_at IS NOT NULL
       AND purged_at IS NULL AND purging_at IS NULL AND trash_until > ?`,
  ).bind(snapshotId, accountId, Date.now()).first()
}

export async function getTrashedSnapshotManifest(env, session, snapshotId) {
  const snapshot = await findTrashedSnapshot(env.DB, snapshotId, session.accountId)
  if (!snapshot) return errorResponse('snapshot_not_found', 404, '回收站备份不存在或已过期。')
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
    sourceEpoch: snapshot.source_epoch,
    revision: snapshot.committed_revision,
    createdAt: snapshot.created_at,
    completedAt: snapshot.completed_at,
  })
}

export async function getSnapshotManifest(env, session, snapshotId, archiveKind = 'snapshot') {
  const snapshot = await findCompletedSnapshot(env.DB, snapshotId, session.accountId, archiveKind)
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
    sourceEpoch: snapshot.source_epoch,
    revision: snapshot.committed_revision,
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
      (object.versionId ?? null) === (snapshot.object_version_id ?? null) &&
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

async function downloadSnapshotRecord(env, session, snapshotId, trashed, archiveKind = 'snapshot') {
  const snapshot = trashed
    ? await findTrashedSnapshot(env.DB, snapshotId, session.accountId)
    : await findCompletedSnapshot(env.DB, snapshotId, session.accountId, archiveKind)
  if (!snapshot) return errorResponse('snapshot_not_found', 404, '备份不存在或尚未完成。')
  if (!(await validatedManifest(snapshot))) {
    return errorResponse('snapshot_manifest_invalid', 503, '备份校验清单不可用；本机和其他备份未改变。')
  }
  if (!(await countStorageRead(env))) {
    return errorResponse('cloud_quota_reached', 429, '云端额度已到保守上限；本机数据不受影响。')
  }

  const storage = getSnapshotStorage(env)
  if (storage.requiresVersionId && !snapshot.object_version_id) {
    return errorResponse('snapshot_unavailable', 503, '云端备份的对象版本标识不可用；请联系管理员检查。')
  }
  const object = await storage.get(snapshot.object_key, snapshot.object_version_id ?? null)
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

export function downloadSnapshot(env, session, snapshotId) {
  return downloadSnapshotRecord(env, session, snapshotId, false)
}

export function downloadTrashedSnapshot(env, session, snapshotId) {
  return downloadSnapshotRecord(env, session, snapshotId, true)
}

export function getChangeBatchManifest(env, session, uploadId) {
  return getSnapshotManifest(env, session, uploadId, 'changes')
}

export function downloadChangeBatch(env, session, uploadId) {
  return downloadSnapshotRecord(env, session, uploadId, false, 'changes')
}

const PURGE_LEASE_MS = 10 * 60 * 1000

/** Permanently remove the exact B2 version before D1 releases its reserved bytes. */
async function deleteStoredObject(env, storage, object) {
  if (storage.requiresVersionId) {
    if (typeof object.object_version_id !== 'string' || object.object_version_id.length === 0) {
      throw new Error('OBJECT_VERSION_ID_REQUIRED')
    }
    if (!(await countStorageRead(env))) return false
    if (!(await storage.head(object.object_key, object.object_version_id))) return true
    if (!(await consumeStorageOperation(env.DB, 'write'))) return false
    await storage.delete(object.object_key, object.object_version_id)
    if (!(await countStorageRead(env))) return false
    return !(await storage.head(object.object_key, object.object_version_id))
  }

  if (!(await countStorageRead(env))) return false
  if (!(await storage.head(object.object_key))) return true
  if (!(await consumeStorageOperation(env.DB, 'write'))) return false
  await storage.delete(object.object_key)
  if (!(await countStorageRead(env))) return false
  return !(await storage.head(object.object_key))
}

export async function cleanupExpiredSnapshots(env, now = Date.now()) {
  const retired = await env.DB.prepare(
    `SELECT b.upload_id, s.id, s.object_key, s.object_version_id, s.expected_bytes, s.purged_at
     FROM cloud_change_batches b
     JOIN snapshot_uploads s ON s.id = b.upload_id
     WHERE b.retired_at IS NOT NULL AND b.purged_at IS NULL
       AND (b.purging_at IS NULL OR b.purging_at <= ?)
       AND NOT EXISTS (
         SELECT 1 FROM cloud_recovery_points p
         WHERE p.account_id = b.account_id AND p.source_epoch = b.source_epoch
           AND b.revision > p.base_revision AND b.revision <= p.target_revision
       )
     ORDER BY b.retired_at LIMIT 10`,
  ).bind(now - PURGE_LEASE_MS).all()

  for (const batch of retired.results ?? []) {
    try {
      const claim = await env.DB.prepare(
        `UPDATE cloud_change_batches SET purging_at = ?
         WHERE upload_id = ? AND retired_at IS NOT NULL AND purged_at IS NULL
           AND (purging_at IS NULL OR purging_at <= ?)
           AND NOT EXISTS (
             SELECT 1 FROM cloud_recovery_points p
             WHERE p.account_id = cloud_change_batches.account_id
               AND p.source_epoch = cloud_change_batches.source_epoch
               AND cloud_change_batches.revision > p.base_revision
               AND cloud_change_batches.revision <= p.target_revision
           )`,
      ).bind(now, batch.upload_id, now - PURGE_LEASE_MS).run()
      if (claim.meta?.changes !== 1) continue

      if (batch.purged_at === null) {
        const storage = getSnapshotStorage(env)
        if (!(await deleteStoredObject(env, storage, batch))) continue
        await env.DB.prepare(
          `UPDATE snapshot_uploads SET purged_at = ?, purging_at = NULL
           WHERE id = ? AND archive_kind = 'changes' AND purged_at IS NULL AND purging_at = ?`,
        ).bind(now, batch.id, now).run()
      }
      await env.DB.prepare(
        `UPDATE cloud_change_batches SET purged_at = ?, purging_at = NULL
         WHERE upload_id = ? AND retired_at IS NOT NULL AND purged_at IS NULL AND purging_at = ?`,
      ).bind(now, batch.upload_id, now).run()
    } catch (error) {
      console.error(JSON.stringify({
        event: 'retired_change_batch_cleanup_failed',
        error: error instanceof Error ? error.name : 'unknown',
      }))
    }
  }

  const { results } = await env.DB.prepare(
    `SELECT id, object_key, object_version_id, expected_bytes FROM snapshot_uploads
     WHERE status = 'completed' AND archive_kind = 'snapshot' AND replaced_at IS NOT NULL
       AND purged_at IS NULL AND trash_until <= ?
       AND (purging_at IS NULL OR purging_at <= ?)
       AND NOT EXISTS (
         SELECT 1 FROM cloud_recovery_points p
         WHERE p.account_id = snapshot_uploads.account_id
           AND p.baseline_snapshot_id = snapshot_uploads.id
       )
     ORDER BY trash_until LIMIT 10`,
  ).bind(now, now - PURGE_LEASE_MS).all()

  for (const snapshot of results ?? []) {
    try {
      const claim = await env.DB.prepare(
        `UPDATE snapshot_uploads SET purging_at = ?
         WHERE id = ? AND status = 'completed' AND archive_kind = 'snapshot'
           AND replaced_at IS NOT NULL AND purged_at IS NULL AND trash_until <= ?
           AND (purging_at IS NULL OR purging_at <= ?)
           AND NOT EXISTS (
             SELECT 1 FROM cloud_recovery_points p
             WHERE p.account_id = snapshot_uploads.account_id
               AND p.baseline_snapshot_id = snapshot_uploads.id
           )`,
      ).bind(now, snapshot.id, now, now - PURGE_LEASE_MS).run()
      if (claim.meta?.changes !== 1) continue

      const storage = getSnapshotStorage(env)
      if (!(await deleteStoredObject(env, storage, snapshot))) continue
      await env.DB.prepare(
        `UPDATE snapshot_uploads SET purged_at = ?, purging_at = NULL
         WHERE id = ? AND purged_at IS NULL AND trash_until <= ?
           AND replaced_at IS NOT NULL AND purging_at = ?`,
      ).bind(now, snapshot.id, now, now).run()
    } catch (error) {
      console.error(JSON.stringify({
        event: 'expired_snapshot_cleanup_failed',
        error: error instanceof Error ? error.name : 'unknown',
      }))
    }
  }
}
