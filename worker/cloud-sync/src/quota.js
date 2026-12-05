export const MAX_STORAGE_BYTES = 5 * 1024 * 1024 * 1024
export const MAX_STORAGE_WRITES_PER_MONTH = 500_000
export const MAX_STORAGE_READS_PER_MONTH = 5_000_000

export function utcMonthKey(now = new Date()) {
  return now.toISOString().slice(0, 7)
}

/** Count an attempted provider operation before calling it; failures count conservatively. */
export async function consumeStorageOperation(db, operationType, now = new Date()) {
  if (operationType !== 'write' && operationType !== 'read') {
    throw new TypeError('Unknown object storage operation type')
  }

  const monthKey = utcMonthKey(now)
  const nowMs = now.getTime()
  await db
    .prepare(
      `INSERT OR IGNORE INTO monthly_storage_operations (month_key, writes_used, reads_used, updated_at)
       VALUES (?, 0, 0, ?)`,
    )
    .bind(monthKey, nowMs)
    .run()

  const field = operationType === 'write' ? 'writes_used' : 'reads_used'
  const limit = operationType === 'write' ? MAX_STORAGE_WRITES_PER_MONTH : MAX_STORAGE_READS_PER_MONTH
  const result = await db
    .prepare(
      `UPDATE monthly_storage_operations
       SET ${field} = ${field} + 1, updated_at = ?
       WHERE month_key = ? AND ${field} < ?`,
    )
    .bind(nowMs, monthKey, limit)
    .run()

  return result.meta.changes === 1
}

export async function readStorageUsage(db, now = new Date()) {
  const monthKey = utcMonthKey(now)
  const [storage, monthly] = await Promise.all([
    db
      .prepare('SELECT stored_bytes, reserved_bytes FROM account_storage_usage WHERE singleton = 1')
      .first(),
    db
      .prepare('SELECT writes_used, reads_used FROM monthly_storage_operations WHERE month_key = ?')
      .bind(monthKey)
      .first(),
  ])

  return {
    storageBytes: storage?.stored_bytes ?? 0,
    reservedBytes: storage?.reserved_bytes ?? 0,
    writesUsed: monthly?.writes_used ?? 0,
    readsUsed: monthly?.reads_used ?? 0,
    monthKey,
    caps: {
      storageBytes: MAX_STORAGE_BYTES,
      writes: MAX_STORAGE_WRITES_PER_MONTH,
      reads: MAX_STORAGE_READS_PER_MONTH,
    },
  }
}
