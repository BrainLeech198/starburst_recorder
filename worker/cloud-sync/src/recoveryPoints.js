import { jsonResponse } from './uploads.js'

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const MAX_BATCH_PAGE = 100

function errorResponse(code, status, message, extra = {}) {
  return jsonResponse({ error: { code, message, ...extra } }, status)
}

function bjtMidnight(year, month, day) {
  return Date.UTC(year, month, day) - BEIJING_OFFSET_MS
}

function bjtNoon(year, month, day) {
  return Date.UTC(year, month, day, 12) - BEIJING_OFFSET_MS
}

function currentScheduledTimes(now = Date.now()) {
  if (!Number.isSafeInteger(now) || now < 0) throw new TypeError('Invalid current time')
  const bjt = new Date(now + BEIJING_OFFSET_MS)
  const times = [bjtMidnight(bjt.getUTCFullYear(), bjt.getUTCMonth(), bjt.getUTCDate())]
  for (let daysAgo = 0; daysAgo <= 3; daysAgo += 1) {
    const date = new Date(Date.UTC(bjt.getUTCFullYear(), bjt.getUTCMonth(), bjt.getUTCDate() - daysAgo))
    times.push(bjtNoon(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  }
  return [...new Set(times)].sort((left, right) => left - right)
}

/** Map Cloudflare's UTC Cron timestamp to a fixed Beijing recovery-point time. */
export function scheduledRecoveryPointPlan(scheduledTime) {
  if (!Number.isSafeInteger(scheduledTime) || scheduledTime < 0) throw new TypeError('Invalid scheduled time')
  const bjt = new Date(scheduledTime + BEIJING_OFFSET_MS)
  if (bjt.getUTCMinutes() !== 0 || bjt.getUTCSeconds() !== 0 || bjt.getUTCMilliseconds() !== 0) {
    throw new TypeError('Cron time is not aligned to a Beijing recovery point')
  }
  const hour = bjt.getUTCHours()
  if (hour !== 0 && hour !== 12) throw new TypeError('Cron time is not a configured Beijing recovery point')

  const midnight = bjtMidnight(bjt.getUTCFullYear(), bjt.getUTCMonth(), bjt.getUTCDate())
  const scheduledAt = hour === 0 ? midnight : bjtNoon(bjt.getUTCFullYear(), bjt.getUTCMonth(), bjt.getUTCDate())
  const retainedScheduledAt = [midnight]
  if (hour === 12) retainedScheduledAt.push(scheduledAt)
  for (let daysAgo = 1; daysAgo <= 3; daysAgo += 1) {
    const date = new Date(Date.UTC(bjt.getUTCFullYear(), bjt.getUTCMonth(), bjt.getUTCDate() - daysAgo))
    retainedScheduledAt.push(bjtNoon(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  }
  return { scheduledAt, retainedScheduledAt: [...new Set(retainedScheduledAt)].sort((a, b) => a - b) }
}

function pointKey(scheduledAt) {
  return `scheduled:${scheduledAt}`
}

async function findVisiblePoint(env, accountId, pointId, now) {
  const times = currentScheduledTimes(now)
  const placeholders = times.map(() => '?').join(', ')
  return env.DB.prepare(
    `SELECT id, account_id, point_key, kind, scheduled_at, baseline_snapshot_id,
            source_epoch, base_revision, target_revision, captured_at, created_at
     FROM cloud_recovery_points
     WHERE id = ? AND account_id = ?
       AND (kind = 'instant' OR scheduled_at IN (${placeholders}))`,
  ).bind(pointId, accountId, ...times).first()
}

async function validBaseline(env, point) {
  return env.DB.prepare(
    `SELECT id, source_epoch, committed_revision, expected_bytes, manifest_sha256, completed_at
     FROM snapshot_uploads
     WHERE id = ? AND account_id = ? AND status = 'completed' AND archive_kind = 'snapshot'
       AND source_epoch = ? AND committed_revision = ? AND purged_at IS NULL AND purging_at IS NULL`,
  ).bind(point.baseline_snapshot_id, point.account_id, point.source_epoch, point.base_revision).first()
}

async function countUsableBatches(env, point) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS batch_count
     FROM cloud_change_batches
     WHERE account_id = ? AND source_epoch = ?
       AND revision > ? AND revision <= ?
       AND purged_at IS NULL AND purging_at IS NULL`,
  ).bind(point.account_id, point.source_epoch, point.base_revision, point.target_revision).first()
  return row?.batch_count ?? -1
}

export async function listRecoveryPoints(env, session, now = Date.now()) {
  const times = currentScheduledTimes(now)
  const placeholders = times.map(() => '?').join(', ')
  const result = await env.DB.prepare(
    `SELECT id, kind, scheduled_at, source_epoch, base_revision, target_revision, captured_at
     FROM cloud_recovery_points
     WHERE account_id = ? AND (kind = 'instant' OR scheduled_at IN (${placeholders}))
       AND EXISTS (
         SELECT 1 FROM snapshot_uploads s
         WHERE s.id = cloud_recovery_points.baseline_snapshot_id
           AND s.account_id = cloud_recovery_points.account_id
           AND s.status = 'completed' AND s.archive_kind = 'snapshot'
           AND s.source_epoch = cloud_recovery_points.source_epoch
           AND s.committed_revision = cloud_recovery_points.base_revision
           AND s.purged_at IS NULL AND s.purging_at IS NULL
       )
       AND (SELECT COUNT(*) FROM cloud_change_batches b
            WHERE b.account_id = cloud_recovery_points.account_id
              AND b.source_epoch = cloud_recovery_points.source_epoch
              AND b.revision > cloud_recovery_points.base_revision
              AND b.revision <= cloud_recovery_points.target_revision
              AND b.purged_at IS NULL AND b.purging_at IS NULL)
           = cloud_recovery_points.target_revision - cloud_recovery_points.base_revision
     ORDER BY CASE kind WHEN 'instant' THEN 0 ELSE 1 END, scheduled_at DESC`,
  ).bind(session.accountId, ...times).all()
  return jsonResponse({
    points: (result.results ?? []).map((point) => ({
      recoveryPointId: point.id,
      kind: point.kind,
      ...(point.scheduled_at === null ? {} : { scheduledAt: point.scheduled_at }),
      sourceEpoch: point.source_epoch,
      baseRevision: point.base_revision,
      revision: point.target_revision,
      capturedAt: point.captured_at,
    })),
  })
}

export async function getRecoveryPointManifest(env, session, pointId, now = Date.now()) {
  const point = await findVisiblePoint(env, session.accountId, pointId, now)
  if (!point) return errorResponse('recovery_point_not_found', 404, '恢复点不存在或已过期。')
  const baseline = await validBaseline(env, point)
  if (!baseline || point.target_revision < point.base_revision) {
    return errorResponse('recovery_point_incomplete', 503, '恢复点的完整 ZIP 基线不可用；本机数据未改变。')
  }
  const expectedBatches = point.target_revision - point.base_revision
  if (!Number.isSafeInteger(expectedBatches) || (await countUsableBatches(env, point)) !== expectedBatches) {
    return errorResponse('recovery_point_incomplete', 503, '恢复点的增量链不连续；本机数据未改变。')
  }
  return jsonResponse({
    recoveryPointId: point.id,
    kind: point.kind,
    ...(point.scheduled_at === null ? {} : { scheduledAt: point.scheduled_at }),
    sourceEpoch: point.source_epoch,
    baseRevision: point.base_revision,
    revision: point.target_revision,
    capturedAt: point.captured_at,
    baseline: {
      snapshotId: baseline.id,
      sourceEpoch: point.source_epoch,
      revision: point.base_revision,
      byteLength: baseline.expected_bytes,
      manifestSha256: baseline.manifest_sha256,
      completedAt: baseline.completed_at,
    },
  })
}

export async function listRecoveryPointBatches(env, session, pointId, afterRevision, now = Date.now()) {
  if (!Number.isSafeInteger(afterRevision) || afterRevision < 0) {
    return errorResponse('invalid_revision', 400, '同步版本号无效。')
  }
  const point = await findVisiblePoint(env, session.accountId, pointId, now)
  if (!point) return errorResponse('recovery_point_not_found', 404, '恢复点不存在或已过期。')
  if (afterRevision < point.base_revision || afterRevision > point.target_revision) {
    return errorResponse('invalid_revision', 400, '请求版本不在恢复点范围内。')
  }

  const result = await env.DB.prepare(
    `SELECT b.revision, b.upload_id, b.source_epoch, b.base_revision, b.created_at
     FROM cloud_change_batches b
     WHERE b.account_id = ? AND b.source_epoch = ?
       AND b.revision > ? AND b.revision <= ?
       AND b.purged_at IS NULL AND b.purging_at IS NULL
       AND EXISTS (
         SELECT 1 FROM cloud_recovery_points p
         WHERE p.id = ? AND p.account_id = b.account_id
           AND b.revision > p.base_revision AND b.revision <= p.target_revision
           AND p.source_epoch = b.source_epoch
       )
     ORDER BY b.revision ASC LIMIT ?`,
  ).bind(session.accountId, point.source_epoch, afterRevision, point.target_revision, point.id, MAX_BATCH_PAGE + 1).all()
  const rows = result.results ?? []
  const hasMore = rows.length > MAX_BATCH_PAGE
  const page = rows.slice(0, MAX_BATCH_PAGE)
  let cursor = afterRevision
  for (const batch of page) {
    if (batch.base_revision !== cursor || batch.revision !== cursor + 1 || batch.source_epoch !== point.source_epoch) {
      return errorResponse('recovery_point_incomplete', 503, '恢复点的增量链不连续；本机数据未改变。')
    }
    cursor = batch.revision
  }
  if ((!hasMore && cursor !== point.target_revision) || (hasMore && cursor === afterRevision)) {
    return errorResponse('recovery_point_incomplete', 503, '恢复点的增量链不完整；本机数据未改变。')
  }
  return jsonResponse({
    recoveryPointId: point.id,
    sourceEpoch: point.source_epoch,
    baseRevision: point.base_revision,
    revision: point.target_revision,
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

/** Save a server-side point only when a baseline and every required delta still exist. */
export async function createScheduledRecoveryPoints(env, scheduledTime, now = Date.now()) {
  const plan = scheduledRecoveryPointPlan(scheduledTime)
  const accounts = await env.DB.prepare('SELECT id FROM cloud_accounts').all()
  const retainedKeys = plan.retainedScheduledAt.map(pointKey)
  let created = 0

  for (const account of accounts.results ?? []) {
    const placeholders = retainedKeys.map(() => '?').join(', ')
    await env.DB.prepare(
      `DELETE FROM cloud_recovery_points
       WHERE account_id = ? AND kind = 'scheduled' AND point_key NOT IN (${placeholders})`,
    ).bind(account.id, ...retainedKeys).run()

    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO cloud_recovery_points (
         id, account_id, point_key, kind, scheduled_at, baseline_snapshot_id,
         source_epoch, base_revision, target_revision, captured_at, created_at
       )
       SELECT ?, a.id, ?, 'scheduled', ?, s.id,
              a.source_epoch, s.committed_revision, a.revision, ?, ?
       FROM cloud_accounts a
       JOIN snapshot_uploads s ON s.id = (
         SELECT candidate.id FROM snapshot_uploads candidate
         WHERE candidate.account_id = a.id AND candidate.source_epoch = a.source_epoch
           AND candidate.status = 'completed' AND candidate.archive_kind = 'snapshot'
           AND candidate.committed_revision IS NOT NULL AND candidate.committed_revision <= a.revision
           AND candidate.purged_at IS NULL AND candidate.purging_at IS NULL
         ORDER BY candidate.committed_revision DESC, candidate.completed_at DESC, candidate.id DESC
         LIMIT 1
       )
       WHERE a.id = ?
         AND (SELECT COUNT(*) FROM cloud_change_batches b
              WHERE b.account_id = a.id AND b.source_epoch = a.source_epoch
                AND b.revision > s.committed_revision AND b.revision <= a.revision
                AND b.purged_at IS NULL AND b.purging_at IS NULL)
             = a.revision - s.committed_revision`,
    ).bind(
      crypto.randomUUID(),
      pointKey(plan.scheduledAt),
      plan.scheduledAt,
      now,
      now,
      account.id,
    ).run()
    created += result.meta?.changes ?? 0
  }

  return { scheduledAt: plan.scheduledAt, considered: accounts.results?.length ?? 0, created }
}
