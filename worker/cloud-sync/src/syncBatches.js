import { jsonResponse } from './uploads.js'

const MAX_BATCH_PAGE = 100

function errorResponse(code, status, message, extra = {}) {
  return jsonResponse({ error: { code, message, ...extra } }, status)
}

/** Return only indexes. ZIP objects remain in object storage and are streamed separately. */
export async function listChangeBatches(env, session, afterRevision) {
  if (!Number.isSafeInteger(afterRevision) || afterRevision < 0) {
    return errorResponse('invalid_revision', 400, '同步版本号无效。')
  }

  const account = await env.DB.prepare(
    'SELECT source_epoch, revision FROM cloud_accounts WHERE id = ?',
  ).bind(session.accountId).first()
  if (!account) return errorResponse('account_not_found', 404, '账户不存在。')
  if (afterRevision > account.revision) {
    return errorResponse('remote_revision_ahead', 409, '本机同步版本高于云端，请先重新读取账户状态。', {
      sourceEpoch: account.source_epoch,
      revision: account.revision,
    })
  }

  const result = await env.DB.prepare(
    `SELECT revision, upload_id, source_epoch, base_revision, created_at
     FROM cloud_change_batches
     WHERE account_id = ? AND revision > ? AND retired_at IS NULL
     ORDER BY revision ASC LIMIT ?`,
  ).bind(session.accountId, afterRevision, MAX_BATCH_PAGE + 1).all()
  const rows = result.results ?? []
  const hasMore = rows.length > MAX_BATCH_PAGE
  const page = rows.slice(0, MAX_BATCH_PAGE)
  let cursor = afterRevision
  for (const batch of page) {
    if (batch.base_revision !== cursor || batch.revision !== cursor + 1) {
      return errorResponse('full_snapshot_required', 409, '云端变更链不连续，需要先下载并比较完整恢复点。', {
        sourceEpoch: account.source_epoch,
        revision: account.revision,
      })
    }
    cursor = batch.revision
  }
  if (!hasMore && cursor !== account.revision) {
    return errorResponse('full_snapshot_required', 409, '云端包含完整恢复点或缺失增量，需要先下载并比较完整恢复点。', {
      sourceEpoch: account.source_epoch,
      revision: account.revision,
    })
  }

  return jsonResponse({
    sourceEpoch: account.source_epoch,
    revision: account.revision,
    afterRevision,
    nextRevision: cursor,
    hasMore,
    batches: page.map((batch) => ({
      revision: batch.revision,
      uploadId: batch.upload_id,
      sourceEpoch: batch.source_epoch,
      baseRevision: batch.base_revision,
      createdAt: batch.created_at,
    })),
  })
}
