const fs = require('node:fs')
const path = require('node:path')
const nodeCrypto = require('node:crypto')

const MIGRATION_NAME = /^\d{4}_[a-z0-9_-]+\.sql$/i

function migrationDigest(sql) {
  return nodeCrypto.createHash('sha256').update(sql).digest('hex')
}

/**
 * Applies the checked-in Cloud Sync SQL files to the isolated local server DB.
 * Existing migration files are immutable: upgrades must add a new numbered file.
 */
function applyCloudSyncMigrations(database, migrationsDirectory) {
  if (!database?.handle || typeof database.handle.exec !== 'function') {
    throw new TypeError('A local SQLite database is required')
  }
  if (typeof migrationsDirectory !== 'string' || migrationsDirectory.trim().length === 0) {
    throw new TypeError('A Cloud Sync migrations directory is required')
  }

  const directory = path.resolve(migrationsDirectory)
  const fileNames = fs.readdirSync(directory)
    .filter((name) => MIGRATION_NAME.test(name))
    .sort()
  if (fileNames.length === 0) throw new Error('LOCAL_MIGRATIONS_NOT_FOUND')

  database.handle.exec(`
    CREATE TABLE IF NOT EXISTS local_server_migrations (
      name TEXT PRIMARY KEY,
      sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
      applied_at INTEGER NOT NULL
    )
  `)

  const applied = database.handle.prepare('SELECT sha256 FROM local_server_migrations WHERE name = ?')
  const record = database.handle.prepare(
    'INSERT INTO local_server_migrations (name, sha256, applied_at) VALUES (?, ?, ?)',
  )
  let appliedCount = 0

  for (const fileName of fileNames) {
    const sql = fs.readFileSync(path.join(directory, fileName), 'utf8')
    if (sql.length === 0 || Buffer.byteLength(sql, 'utf8') > 2_000_000) {
      throw new Error(`LOCAL_MIGRATION_INVALID:${fileName}`)
    }
    const sha256 = migrationDigest(sql)
    const previous = applied.get(fileName)
    if (previous) {
      if (previous.sha256 !== sha256) throw new Error(`LOCAL_MIGRATION_CHANGED:${fileName}`)
      continue
    }

    database.handle.exec('BEGIN IMMEDIATE')
    try {
      database.handle.exec(sql)
      record.run(fileName, sha256, Date.now())
      database.handle.exec('COMMIT')
      appliedCount += 1
    } catch (error) {
      try { database.handle.exec('ROLLBACK') } catch { /* Keep the migration failure. */ }
      throw new Error(`LOCAL_MIGRATION_FAILED:${fileName}`, { cause: error })
    }
  }

  return { applied: appliedCount, total: fileNames.length }
}

module.exports = { applyCloudSyncMigrations }
