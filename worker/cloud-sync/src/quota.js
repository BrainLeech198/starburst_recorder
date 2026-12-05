export const MAX_R2_STORAGE_BYTES = 5 * 1024 * 1024 * 1024
export const MAX_R2_CLASS_A_PER_MONTH = 500_000
export const MAX_R2_CLASS_B_PER_MONTH = 5_000_000

export function utcMonthKey(now = new Date()) {
  return now.toISOString().slice(0, 7)
}

/** Count the attempted R2 operation before calling R2. A failed attempt is counted conservatively. */
export async function consumeR2Operation(db, operationClass, now = new Date()) {
  if (operationClass !== 'A' && operationClass !== 'B') {
    throw new TypeError('Unknown R2 operation class')
  }

  const monthKey = utcMonthKey(now)
  const nowMs = now.getTime()
  await db
    .prepare(
      `INSERT OR IGNORE INTO monthly_r2_operations (month_key, class_a_used, class_b_used, updated_at)
       VALUES (?, 0, 0, ?)`,
    )
    .bind(monthKey, nowMs)
    .run()

  const field = operationClass === 'A' ? 'class_a_used' : 'class_b_used'
  const limit = operationClass === 'A' ? MAX_R2_CLASS_A_PER_MONTH : MAX_R2_CLASS_B_PER_MONTH
  const result = await db
    .prepare(
      `UPDATE monthly_r2_operations
       SET ${field} = ${field} + 1, updated_at = ?
       WHERE month_key = ? AND ${field} < ?`,
    )
    .bind(nowMs, monthKey, limit)
    .run()

  return result.meta.changes === 1
}

export async function readR2Usage(db, now = new Date()) {
  const monthKey = utcMonthKey(now)
  const [storage, monthly] = await Promise.all([
    db
      .prepare('SELECT stored_bytes, reserved_bytes FROM account_storage_usage WHERE singleton = 1')
      .first(),
    db
      .prepare('SELECT class_a_used, class_b_used FROM monthly_r2_operations WHERE month_key = ?')
      .bind(monthKey)
      .first(),
  ])

  return {
    storageBytes: storage?.stored_bytes ?? 0,
    reservedBytes: storage?.reserved_bytes ?? 0,
    classAUsed: monthly?.class_a_used ?? 0,
    classBUsed: monthly?.class_b_used ?? 0,
    monthKey,
    caps: {
      storageBytes: MAX_R2_STORAGE_BYTES,
      classA: MAX_R2_CLASS_A_PER_MONTH,
      classB: MAX_R2_CLASS_B_PER_MONTH,
    },
  }
}
