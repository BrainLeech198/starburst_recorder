import { consumeStorageOperation, MAX_STORAGE_BYTES, readStorageUsage } from './quota.js'
import { getSnapshotStorage } from './objectStorage.js'

export const PART_SIZE_BYTES = 8 * 1024 * 1024

const STARTING_TTL_MS = 8 * 24 * 60 * 60 * 1000
const UPLOAD_TTL_MS = 48 * 60 * 60 * 1000
const PART_LOCK_MS = 2 * 60 * 1000
const MAX_PARTS = 10_000
const SLOT_KEYS = new Set([
  'instant',
  'manual',
  'scheduled-today-00',
  'scheduled-today-12',
  'scheduled-yesterday-12',
  'scheduled-two-days-12',
  'scheduled-three-days-12',
])

const encoder = new TextEncoder()

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function errorResponse(code, status, message, extra = {}) {
  return jsonResponse({ error: { code, message, ...extra } }, status)
}

async function readSmallJson(request, maximumBytes = 256 * 1024) {
  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > maximumBytes) return null
  const text = await request.text()
  if (encoder.encode(text).byteLength > maximumBytes) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('')
}

function isSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

function manifestText(byteLength, partHashes) {
  return JSON.stringify({ version: 1, byteLength, partSize: PART_SIZE_BYTES, partHashes })
}

async function findUpload(db, uploadId, accountId) {
  return db
    .prepare('SELECT * FROM snapshot_uploads WHERE id = ? AND account_id = ?')
    .bind(uploadId, accountId)
    .first()
}

async function setUploadStatus(db, upload, status) {
  await db
    .prepare(
      `UPDATE snapshot_uploads SET status = ?
       WHERE id = ? AND account_id = ? AND status IN ('starting', 'uploading', 'finalizing', 'aborting')`,
    )
    .bind(status, upload.id, upload.account_id)
    .run()
}

async function countStorageOperation(env, operationType) {
  try {
    return await consumeStorageOperation(env.DB, operationType)
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'storage_usage_counter_failed',
        operationType,
        error: error instanceof Error ? error.name : 'unknown',
      }),
    )
    throw new Error('USAGE_COUNTER_UNAVAILABLE', { cause: error })
  }
}

function responseForQuotaError() {
  return errorResponse('cloud_quota_reached', 429, '云端额度已到保守上限；本机数据不受影响。')
}

export async function startUpload(request, env, session, archiveKind = 'snapshot') {
  const body = await readSmallJson(request)
  if (!body || typeof body !== 'object') {
    return errorResponse('invalid_request', 400, '上传信息格式不正确。')
  }

  const byteLength = body.byteLength
  const partHashes = body.partSha256
  const slot = body.slot
  const sourceEpoch = body.sourceEpoch
  const baseRevision = body.baseRevision
  if (
    !Number.isSafeInteger(byteLength) ||
    byteLength <= 0 ||
    byteLength > MAX_STORAGE_BYTES ||
    !Number.isSafeInteger(sourceEpoch) || sourceEpoch < 1 ||
    !Number.isSafeInteger(baseRevision) || baseRevision < 0 ||
    !['snapshot', 'changes'].includes(archiveKind) ||
    (archiveKind === 'changes' && slot !== 'instant') ||
    !SLOT_KEYS.has(slot) ||
    !Array.isArray(partHashes)
  ) {
    return errorResponse('invalid_request', 400, '备份大小、恢复槽或分块清单无效。')
  }

  const partCount = Math.ceil(byteLength / PART_SIZE_BYTES)
  if (partCount < 1 || partCount > MAX_PARTS || partHashes.length !== partCount || !partHashes.every(isSha256)) {
    return errorResponse('invalid_request', 400, '分块数量或 SHA-256 清单无效。')
  }

  const id = crypto.randomUUID()
  const now = Date.now()
  const objectKey = `uploads/${session.accountId}/${id}.zip`
  const manifestSha256 = await sha256Hex(encoder.encode(manifestText(byteLength, partHashes)))
  const cleanupAfter = now + STARTING_TTL_MS

  try {
    await env.DB.prepare(
      `INSERT INTO snapshot_uploads (
         id, account_id, device_id, slot, object_key, expected_bytes, part_size,
         part_count, part_hashes_json, manifest_sha256, status, created_at, cleanup_after,
         source_epoch, base_revision, archive_kind
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'starting', ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        session.accountId,
        session.deviceId,
        slot,
        objectKey,
        byteLength,
        PART_SIZE_BYTES,
        partCount,
        JSON.stringify(partHashes),
        manifestSha256,
        now,
        cleanupAfter,
        sourceEpoch,
        baseRevision,
        archiveKind,
      )
      .run()
  } catch (error) {
    if (error instanceof Error && error.message.includes('SOURCE_STATE_CHANGED')) {
      const state = await env.DB.prepare(
        'SELECT primary_device_id AS primaryDeviceId, source_epoch AS sourceEpoch, revision FROM cloud_accounts WHERE id = ?',
      ).bind(session.accountId).first()
      return errorResponse('source_state_changed', 409, '主源或远端版本已变化，请重新同步后再上传。', state ?? {})
    }
    if (error instanceof Error && error.message.includes('QUOTA_STORAGE')) {
      return responseForQuotaError()
    }
    throw error
  }

  const operationAllowed = await countStorageOperation(env, 'write')
  if (!operationAllowed) {
    await setUploadStatus(env.DB, { id, account_id: session.accountId }, 'failed')
    return responseForQuotaError()
  }

  let multipart
  try {
    multipart = await getSnapshotStorage(env).createMultipartUpload(objectKey, {
      storageClass: 'Standard',
      httpMetadata: { contentType: 'application/zip' },
      customMetadata: { manifestSha256, expectedBytes: String(byteLength), uploadId: id },
    })
  } catch (error) {
    // The provider may have created the multipart session before the response was lost.
    // Keep the reservation until provider lifecycle cleanup or a later explicit abort.
    console.error(JSON.stringify({ event: 'object_multipart_start_failed', error: error instanceof Error ? error.name : 'unknown' }))
    return errorResponse('storage_unavailable', 503, '云端暂时无法接收备份；本机数据已保留。')
  }

  const result = await env.DB.prepare(
    `UPDATE snapshot_uploads
     SET multipart_upload_id = ?, status = 'uploading', cleanup_after = ?
     WHERE id = ? AND account_id = ? AND status = 'starting'`,
  )
    .bind(multipart.uploadId, Date.now() + UPLOAD_TTL_MS, id, session.accountId)
    .run()

  if (result.meta.changes !== 1) {
    try {
      await multipart.abort()
    } catch (error) {
      console.error(JSON.stringify({ event: 'object_multipart_abort_failed', error: error instanceof Error ? error.name : 'unknown' }))
      return errorResponse('upload_state_unavailable', 503, '上传会话未能保存；系统保留额度并会继续清理，本机数据已保留。')
    }
    await setUploadStatus(env.DB, { id, account_id: session.accountId }, 'failed')
    return errorResponse('upload_state_unavailable', 503, '上传会话未能保存；本机数据已保留。')
  }

  return jsonResponse({
    uploadId: id,
    slot,
    archiveKind,
    byteLength,
    partSize: PART_SIZE_BYTES,
    partCount,
    manifestSha256,
    expiresAt: Date.now() + UPLOAD_TTL_MS,
  }, 201)
}

async function claimPart(db, uploadId, partNumber, expectedHash, expectedBytes, now) {
  const insert = await db
    .prepare(
      `INSERT OR IGNORE INTO snapshot_upload_parts
       (upload_id, part_number, sha256, size_bytes, status, lock_until, updated_at)
       VALUES (?, ?, ?, ?, 'uploading', ?, ?)`,
    )
    .bind(uploadId, partNumber, expectedHash, expectedBytes, now + PART_LOCK_MS, now)
    .run()
  if (insert.meta.changes === 1) return { claimed: true }

  const current = await db
    .prepare('SELECT sha256, etag, size_bytes, status, lock_until FROM snapshot_upload_parts WHERE upload_id = ? AND part_number = ?')
    .bind(uploadId, partNumber)
    .first()
  if (!current) return { claimed: false }
  if (current.status === 'uploaded') {
    return current.sha256 === expectedHash && current.size_bytes === expectedBytes
      ? { claimed: false, existingEtag: current.etag }
      : { claimed: false }
  }
  if (current.status === 'uploading' && current.lock_until > now) return { claimed: false, locked: true }

  const update = await db
    .prepare(
      `UPDATE snapshot_upload_parts
       SET sha256 = ?, size_bytes = ?, status = 'uploading', lock_until = ?, updated_at = ?, etag = NULL
       WHERE upload_id = ? AND part_number = ? AND (status != 'uploading' OR lock_until <= ?)`,
    )
    .bind(expectedHash, expectedBytes, now + PART_LOCK_MS, now, uploadId, partNumber, now)
    .run()
  return { claimed: update.meta.changes === 1, locked: update.meta.changes !== 1 }
}

async function releasePartClaim(db, uploadId, partNumber, status = 'failed') {
  await db
    .prepare(
      `UPDATE snapshot_upload_parts SET status = ?, lock_until = 0, updated_at = ?
       WHERE upload_id = ? AND part_number = ? AND status = 'uploading'`,
    )
    .bind(status, Date.now(), uploadId, partNumber)
    .run()
}

async function readPartBody(request, expectedBytes) {
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null && Number(contentLength) !== expectedBytes) {
    return { ok: false }
  }
  if (!request.body) return { ok: false }

  const reader = request.body.getReader()
  const chunks = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > expectedBytes) {
        await reader.cancel()
        return { ok: false }
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  if (totalBytes !== expectedBytes) return { ok: false }
  const bytes = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { ok: true, bytes: bytes.buffer }
}

export async function uploadPart(request, env, session, uploadId, partNumber) {
  if (!Number.isInteger(partNumber) || partNumber < 1) {
    return errorResponse('invalid_part', 400, '分块编号无效。')
  }
  const upload = await findUpload(env.DB, uploadId, session.accountId)
  if (!upload) return errorResponse('upload_not_found', 404, '上传会话不存在。')
  if (upload.status !== 'uploading' || upload.cleanup_after <= Date.now()) {
    return errorResponse('upload_not_active', 409, '上传会话已结束或已过期。')
  }
  if (partNumber > upload.part_count) return errorResponse('invalid_part', 400, '分块编号超出范围。')

  const partHashes = JSON.parse(upload.part_hashes_json)
  const expectedHash = partHashes[partNumber - 1]
  const offset = (partNumber - 1) * upload.part_size
  const expectedBytes = Math.min(upload.part_size, upload.expected_bytes - offset)
  const body = await readPartBody(request, expectedBytes)
  if (!body.ok) {
    return errorResponse('part_size_mismatch', 400, '分块大小与上传清单不一致。')
  }

  const actualHash = await sha256Hex(body.bytes)
  if (actualHash !== expectedHash || request.headers.get('x-chunk-sha256') !== expectedHash) {
    return errorResponse('part_checksum_mismatch', 400, '分块校验失败，请从本机重新生成该分块。')
  }

  const claim = await claimPart(env.DB, uploadId, partNumber, expectedHash, expectedBytes, Date.now())
  if (claim.existingEtag) {
    return jsonResponse({ uploadId, partNumber, etag: claim.existingEtag, alreadyUploaded: true })
  }
  if (!claim.claimed) {
    return errorResponse(claim.locked ? 'part_in_progress' : 'part_conflict', 409, '该分块正在处理，请稍后重试。')
  }

  const operationAllowed = await countStorageOperation(env, 'write')
  if (!operationAllowed) {
    await releasePartClaim(env.DB, uploadId, partNumber)
    return responseForQuotaError()
  }

  try {
    const multipart = getSnapshotStorage(env).resumeMultipartUpload(upload.object_key, upload.multipart_upload_id)
    const part = await multipart.uploadPart(partNumber, body.bytes)
    await env.DB.prepare(
      `UPDATE snapshot_upload_parts
       SET status = 'uploaded', etag = ?, lock_until = 0, updated_at = ?
       WHERE upload_id = ? AND part_number = ? AND status = 'uploading'`,
    )
      .bind(part.etag, Date.now(), uploadId, partNumber)
      .run()
    return jsonResponse({ uploadId, partNumber, etag: part.etag })
  } catch (error) {
    await releasePartClaim(env.DB, uploadId, partNumber)
    console.error(JSON.stringify({ event: 'object_part_upload_failed', partNumber, error: error instanceof Error ? error.name : 'unknown' }))
    return errorResponse('part_upload_failed', 502, '分块未确认，可重试该分块；原有恢复点未改变。')
  }
}

async function readUploadedParts(db, upload) {
  const rows = await db
    .prepare(
      `SELECT part_number, sha256, size_bytes, etag, status
       FROM snapshot_upload_parts WHERE upload_id = ? ORDER BY part_number`,
    )
    .bind(upload.id)
    .all()
  const parts = rows.results ?? []
  if (parts.length !== upload.part_count) return null
  const hashes = JSON.parse(upload.part_hashes_json)
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]
    const expectedBytes = Math.min(upload.part_size, upload.expected_bytes - index * upload.part_size)
    if (
      part.part_number !== index + 1 ||
      part.status !== 'uploaded' ||
      !part.etag ||
      part.size_bytes !== expectedBytes ||
      part.sha256 !== hashes[index]
    ) {
      return null
    }
  }
  return parts.map(({ part_number, etag }) => ({ partNumber: part_number, etag }))
}

function completedObjectMatches(object, upload) {
  return Boolean(
    object &&
      object.size === upload.expected_bytes &&
      object.customMetadata?.manifestSha256 === upload.manifest_sha256 &&
      object.customMetadata?.expectedBytes === String(upload.expected_bytes) &&
      object.customMetadata?.uploadId === upload.id,
  )
}

async function commitCompletedUpload(env, upload, object) {
  const requiresVersionId = (env.OBJECT_STORAGE_PROVIDER ?? 'r2') === 'b2'
  if (!completedObjectMatches(object, upload) || (requiresVersionId && !object.versionId)) {
    // Keep the reservation for inspection: the completed object is not yet
    // verified as this upload's recoverable version. Never best-effort delete it.
    return errorResponse('object_validation_failed', 503, '云端对象与清单不符；系统保留该上传及配额，不会替换已有恢复点。')
  }

  let result
  try {
    result = await env.DB.prepare(
    `UPDATE snapshot_uploads
     SET status = 'completed', object_etag = ?, object_version_id = ?, completed_at = ?, cleanup_after = 0
     WHERE id = ? AND account_id = ? AND status = 'finalizing'`,
    )
    .bind(object.httpEtag, object.versionId ?? null, Date.now(), upload.id, upload.account_id)
    .run()
  } catch (error) {
    if (error instanceof Error && error.message.includes('SOURCE_STATE_CHANGED')) {
      const state = await env.DB.prepare(
        'SELECT primary_device_id AS primaryDeviceId, source_epoch AS sourceEpoch, revision FROM cloud_accounts WHERE id = ?',
      ).bind(upload.account_id).first()
      return errorResponse('source_state_changed', 409, '上传期间主源或远端版本已变化；该对象不会成为可恢复备份。', state ?? {})
    }
    throw error
  }

  if (result.meta.changes !== 1) {
    const current = await findUpload(env.DB, upload.id, upload.account_id)
    if (current?.status !== 'completed') {
      return errorResponse('upload_state_unavailable', 503, '备份已传到临时对象，但状态尚未确认；可安全重试完成操作。')
    }
  }

  return jsonResponse({
    snapshotId: upload.id,
    slot: upload.slot,
    archiveKind: upload.archive_kind ?? 'snapshot',
    byteLength: upload.expected_bytes,
    manifestSha256: upload.manifest_sha256,
    revision: (upload.committed_revision ?? upload.base_revision + 1),
    etag: object.httpEtag,
    completedAt: Date.now(),
  })
}

export async function completeUpload(env, session, uploadId) {
  let upload = await findUpload(env.DB, uploadId, session.accountId)
  if (!upload) return errorResponse('upload_not_found', 404, '上传会话不存在。')
  if (upload.status === 'completed') {
    return jsonResponse({
      snapshotId: upload.id,
      slot: upload.slot,
      archiveKind: upload.archive_kind ?? 'snapshot',
      byteLength: upload.expected_bytes,
      manifestSha256: upload.manifest_sha256,
      revision: upload.committed_revision ?? upload.base_revision + 1,
      etag: upload.object_etag,
      completedAt: upload.completed_at,
      alreadyCompleted: true,
    })
  }
  if (upload.status !== 'uploading' && upload.status !== 'finalizing') {
    return errorResponse('upload_not_active', 409, '上传会话已结束。')
  }

  const parts = await readUploadedParts(env.DB, upload)
  if (!parts) return errorResponse('parts_incomplete', 409, '仍有分块未完成校验；请补传后再完成。')

  if (upload.status === 'uploading') {
    const lock = await env.DB.prepare(
      `UPDATE snapshot_uploads SET status = 'finalizing'
       WHERE id = ? AND account_id = ? AND status = 'uploading'`,
    )
      .bind(uploadId, session.accountId)
      .run()
    if (lock.meta.changes !== 1) {
      upload = await findUpload(env.DB, uploadId, session.accountId)
      if (upload?.status !== 'finalizing') {
        return errorResponse('upload_state_conflict', 409, '上传状态已变化，请刷新后重试。')
      }
    } else {
      upload = await findUpload(env.DB, uploadId, session.accountId)
    }
  }

  let completedVersionId = null
  try {
    if (!(await countStorageOperation(env, 'read'))) return responseForQuotaError()
    const storage = getSnapshotStorage(env)
    const existingObject = await storage.head(upload.object_key)
    if (existingObject) return commitCompletedUpload(env, upload, existingObject)

    if (!(await countStorageOperation(env, 'write'))) return responseForQuotaError()
    const multipart = storage.resumeMultipartUpload(upload.object_key, upload.multipart_upload_id)
    completedVersionId = await multipart.complete(parts)
    if (!(await countStorageOperation(env, 'read'))) return responseForQuotaError()
    const object = await storage.head(upload.object_key, completedVersionId ?? null)
    if (!object) throw new Error('COMPLETED_OBJECT_MISSING')
    return commitCompletedUpload(env, upload, object)
  } catch (error) {
    try {
      if (!(await countStorageOperation(env, 'read'))) return responseForQuotaError()
      const storage = getSnapshotStorage(env)
      const object = await storage.head(upload.object_key, completedVersionId ?? null)
      if (object) return commitCompletedUpload(env, upload, object)
    } catch {
      // Leave the upload and storage reservation intact; the client can retry safely.
    }
    console.error(JSON.stringify({ event: 'object_multipart_complete_failed', error: error instanceof Error ? error.name : 'unknown' }))
    return errorResponse('complete_failed', 502, '备份尚未确认完成，可安全重试；本机数据未改变。')
  }
}

export async function abortUpload(env, session, uploadId) {
  let upload = await findUpload(env.DB, uploadId, session.accountId)
  if (!upload) return errorResponse('upload_not_found', 404, '上传会话不存在。')
  if (upload.status === 'completed') return errorResponse('snapshot_preserved', 409, '已完成的备份不会通过取消上传删除。')
  if (upload.status === 'aborted' || upload.status === 'failed') return new Response(null, { status: 204 })
  if (upload.status === 'finalizing') {
    return errorResponse('snapshot_finalizing', 409, '备份正在确认完成，请稍后查看状态。')
  }

  if (upload.status !== 'aborting') {
    const lock = await env.DB.prepare(
      `UPDATE snapshot_uploads SET status = 'aborting'
       WHERE id = ? AND account_id = ? AND status IN ('starting', 'uploading')`,
    )
      .bind(uploadId, session.accountId)
      .run()
    if (lock.meta.changes !== 1) {
      upload = await findUpload(env.DB, uploadId, session.accountId)
      if (upload?.status !== 'aborting') {
        return errorResponse('upload_state_conflict', 409, '上传状态已变化，请刷新后重试。')
      }
    } else {
      upload = await findUpload(env.DB, uploadId, session.accountId)
    }
  }

  if (upload.multipart_upload_id) {
    try {
      await getSnapshotStorage(env).resumeMultipartUpload(upload.object_key, upload.multipart_upload_id).abort()
    } catch (error) {
      console.error(JSON.stringify({ event: 'object_multipart_abort_failed', error: error instanceof Error ? error.name : 'unknown' }))
      return errorResponse('abort_failed', 503, '暂时无法释放上传空间，请稍后重试。')
    }
  }
  await setUploadStatus(env.DB, upload, 'aborted')
  return new Response(null, { status: 204 })
}

export async function getUpload(env, session, uploadId) {
  const upload = await findUpload(env.DB, uploadId, session.accountId)
  if (!upload) return errorResponse('upload_not_found', 404, '上传会话不存在。')
  return jsonResponse({
    uploadId: upload.id,
    slot: upload.slot,
    archiveKind: upload.archive_kind ?? 'snapshot',
    status: upload.status,
    byteLength: upload.expected_bytes,
    partSize: upload.part_size,
    partCount: upload.part_count,
    manifestSha256: upload.manifest_sha256,
    createdAt: upload.created_at,
    expiresAt: upload.cleanup_after,
  })
}

export async function cleanupExpiredUploads(env, now = Date.now()) {
  const result = await env.DB.prepare(
    `SELECT id, account_id, object_key, multipart_upload_id, status, created_at
     FROM snapshot_uploads
     WHERE status IN ('starting', 'uploading', 'finalizing', 'aborting') AND cleanup_after <= ?
     ORDER BY cleanup_after LIMIT 10`,
  )
    .bind(now)
    .all()

  for (const upload of result.results ?? []) {
    if (upload.status === 'finalizing') {
      await completeUpload(env, { accountId: upload.account_id }, upload.id)
      continue
    }

    if (upload.status === 'starting' || !upload.multipart_upload_id) {
      if (now - upload.created_at >= STARTING_TTL_MS) {
        await setUploadStatus(env.DB, upload, 'failed')
      }
      continue
    }

    const response = await abortUpload(env, { accountId: upload.account_id }, upload.id)
    if (!response.ok) {
      console.error(JSON.stringify({ event: 'expired_upload_cleanup_failed', status: response.status }))
    }
  }
}

export async function getQuota(env) {
  return jsonResponse(await readStorageUsage(env.DB))
}
