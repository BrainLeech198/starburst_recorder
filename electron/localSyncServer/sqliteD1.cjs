const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')

function normalizeBindings(values) {
  return values.map((value) => {
    if (value === undefined) return null
    if (typeof value === 'boolean') return value ? 1 : 0
    if (value instanceof ArrayBuffer) return Buffer.from(value)
    if (ArrayBuffer.isView(value) && !Buffer.isBuffer(value)) {
      return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
    }
    return value
  })
}

function resultMeta(changes = 0, lastRowId = 0) {
  return {
    changes: Number(changes),
    last_row_id: Number(lastRowId),
    duration: 0,
  }
}

class LocalD1Statement {
  constructor(database, sql, values = []) {
    this.database = database
    this.sql = sql
    this.values = values
  }

  bind(...values) {
    return new LocalD1Statement(this.database, this.sql, normalizeBindings(values))
  }

  async first(columnName) {
    const row = this.database.handle.prepare(this.sql).get(...this.values) ?? null
    if (columnName === undefined || row === null) return row
    return row[columnName] ?? null
  }

  async all() {
    const results = this.database.handle.prepare(this.sql).all(...this.values)
    return {
      success: true,
      results,
      meta: resultMeta(),
    }
  }

  async run() {
    const result = this.database.handle.prepare(this.sql).run(...this.values)
    return {
      success: true,
      meta: resultMeta(result.changes, result.lastInsertRowid),
    }
  }

  runInBatch() {
    const firstWord = /^\s*([a-z]+)/i.exec(this.sql)?.[1]?.toLowerCase()
    if (firstWord === 'select' || firstWord === 'pragma' || firstWord === 'explain') {
      const results = this.database.handle.prepare(this.sql).all(...this.values)
      return { success: true, results, meta: resultMeta() }
    }
    const result = this.database.handle.prepare(this.sql).run(...this.values)
    return { success: true, meta: resultMeta(result.changes, result.lastInsertRowid) }
  }
}

/**
 * Minimal Cloudflare D1-compatible surface used by worker/cloud-sync/src.
 * The handle is server-only and must never cross Electron IPC.
 */
class LocalD1Database {
  constructor(handle, filePath) {
    this.handle = handle
    this.filePath = filePath
  }

  prepare(sql) {
    if (typeof sql !== 'string' || sql.length === 0 || sql.length > 100_000) {
      throw new TypeError('Invalid local D1 SQL statement')
    }
    return new LocalD1Statement(this, sql)
  }

  async batch(statements) {
    if (!Array.isArray(statements) || statements.some((item) => !(item instanceof LocalD1Statement))) {
      throw new TypeError('Local D1 batch accepts only prepared statements from this database')
    }

    const results = []
    this.handle.exec('BEGIN IMMEDIATE')
    try {
      for (const statement of statements) results.push(statement.runInBatch())
      this.handle.exec('COMMIT')
      return results
    } catch (error) {
      try { this.handle.exec('ROLLBACK') } catch { /* Preserve the original SQL error. */ }
      throw error
    }
  }

  exec(sql) {
    if (typeof sql !== 'string' || sql.length > 2_000_000) {
      throw new TypeError('Invalid local D1 SQL script')
    }
    this.handle.exec(sql)
    return { count: 0, duration: 0 }
  }

  close() {
    this.handle.close()
  }
}

function openLocalD1(filePath) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    throw new TypeError('A local server database path is required')
  }
  const resolvedPath = path.resolve(filePath)
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true })
  const handle = new DatabaseSync(resolvedPath)
  handle.exec('PRAGMA journal_mode = WAL')
  handle.exec('PRAGMA synchronous = FULL')
  handle.exec('PRAGMA foreign_keys = ON')
  return new LocalD1Database(handle, resolvedPath)
}

module.exports = { LocalD1Database, openLocalD1 }
