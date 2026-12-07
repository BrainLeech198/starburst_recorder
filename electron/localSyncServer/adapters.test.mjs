import { createRequire } from 'node:module'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { getSnapshotStorage } from '../../worker/cloud-sync/src/objectStorage.js'

const require = createRequire(import.meta.url)
const { openLocalD1 } = require('./sqliteD1.cjs')
const { FilesystemObjectStorage } = require('./filesystemObjectStorage.cjs')
const { applyCloudSyncMigrations } = require('./migrations.cjs')

let temporaryDirectory

async function createTemporaryDirectory() {
  temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-local-sync-'))
  return temporaryDirectory
}

afterEach(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
  temporaryDirectory = undefined
})

describe('local sync SQLite adapter', () => {
  it('keeps rows in a separate server database and rolls back failed batches', async () => {
    const directory = await createTemporaryDirectory()
    const databasePath = path.join(directory, 'server.sqlite')
    const database = openLocalD1(databasePath)

    try {
      database.exec('CREATE TABLE accounts (id TEXT PRIMARY KEY, enabled INTEGER NOT NULL)')
      await database.prepare('INSERT INTO accounts (id, enabled) VALUES (?, ?)').bind('synthetic', true).run()

      await expect(database.batch([
        database.prepare('INSERT INTO accounts (id, enabled) VALUES (?, ?)').bind('rolled-back', false),
        database.prepare('INSERT INTO missing_table (id) VALUES (?)').bind('failure'),
      ])).rejects.toThrow()

      expect(await database.prepare('SELECT id, enabled FROM accounts').all()).toMatchObject({
        results: [{ id: 'synthetic', enabled: 1 }],
      })
      expect(await database.prepare('SELECT id FROM accounts WHERE id = ?').bind('rolled-back').first()).toBeNull()
      expect(await readFile(databasePath)).toBeInstanceOf(Buffer)
    } finally {
      database.close()
    }
  })

  it('applies all Cloud Sync migrations once and keeps an immutable checksum ledger', async () => {
    const directory = await createTemporaryDirectory()
    const database = openLocalD1(path.join(directory, 'server.sqlite'))
    const migrationsDirectory = fileURLToPath(new URL('../../worker/cloud-sync/migrations/', import.meta.url))

    try {
      expect(applyCloudSyncMigrations(database, migrationsDirectory)).toEqual({ applied: 12, total: 12 })
      expect(applyCloudSyncMigrations(database, migrationsDirectory)).toEqual({ applied: 0, total: 12 })
      expect(await database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cloud_recovery_points'").first())
        .toMatchObject({ name: 'cloud_recovery_points' })
    } finally {
      database.close()
    }
  })

  it('rolls back a failed migration and does not record it as applied', async () => {
    const directory = await createTemporaryDirectory()
    const migrationsDirectory = path.join(directory, 'migrations')
    await mkdir(migrationsDirectory)
    await writeFile(path.join(migrationsDirectory, '0001_good.sql'), 'CREATE TABLE good (id TEXT PRIMARY KEY);')
    await writeFile(path.join(migrationsDirectory, '0002_bad.sql'), 'CREATE TABLE bad (id TEXT PRIMARY KEY); INSERT INTO missing_table VALUES (1);')
    const database = openLocalD1(path.join(directory, 'server.sqlite'))

    try {
      expect(() => applyCloudSyncMigrations(database, migrationsDirectory)).toThrow('LOCAL_MIGRATION_FAILED:0002_bad.sql')
      expect(await database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'good'").first())
        .toMatchObject({ name: 'good' })
      expect(await database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'bad'").first()).toBeNull()
      expect(await database.prepare('SELECT name FROM local_server_migrations').all()).toMatchObject({
        results: [{ name: '0001_good.sql' }],
      })
    } finally {
      database.close()
    }
  })
})

describe('local filesystem object storage', () => {
  it('selects the local adapter without loading the Backblaze client', () => {
    const localStorage = new FilesystemObjectStorage(path.join(os.tmpdir(), 'starburst-local-test'))
    expect(getSnapshotStorage({ OBJECT_STORAGE_PROVIDER: 'filesystem', LOCAL_OBJECTS: localStorage })).toBe(localStorage)
  })

  it('verifies a multipart ZIP, reads its exact version, and deletes only that version', async () => {
    const directory = await createTemporaryDirectory()
    const storage = new FilesystemObjectStorage(path.join(directory, 'server-data'))
    const archive = Buffer.from('synthetic-zip-payload')
    const partHash = createHash('sha256').update(archive).digest('hex')
    const manifestSha256 = createHash('sha256').update(JSON.stringify({
      version: 1,
      byteLength: archive.byteLength,
      partSize: 8 * 1024 * 1024,
      partHashes: [partHash],
    })).digest('hex')
    const key = 'uploads/synthetic-account/synthetic-upload.zip'
    const options = {
      httpMetadata: { contentType: 'application/zip' },
      customMetadata: {
        manifestSha256,
        expectedBytes: String(archive.byteLength),
        uploadId: 'synthetic-upload',
      },
    }

    const firstUpload = await storage.createMultipartUpload(key, options)
    const firstPart = await firstUpload.uploadPart(1, archive)
    const firstVersion = await firstUpload.complete([{ partNumber: 1, etag: firstPart.etag }])

    const secondUpload = await storage.createMultipartUpload(key, options)
    const secondPart = await secondUpload.uploadPart(1, archive)
    const secondVersion = await secondUpload.complete([{ partNumber: 1, etag: secondPart.etag }])

    expect(storage.requiresVersionId).toBe(true)
    expect(await storage.head(key, firstVersion)).toMatchObject({ size: archive.byteLength, versionId: firstVersion })
    const downloaded = await storage.get(key, secondVersion)
    const downloadedChunks = []
    for await (const chunk of downloaded.body) downloadedChunks.push(Buffer.from(chunk))
    expect(Buffer.concat(downloadedChunks)).toEqual(archive)

    await storage.delete(key, firstVersion)
    expect(await storage.head(key, firstVersion)).toBeNull()
    expect(await storage.head(key, secondVersion)).toMatchObject({ size: archive.byteLength, versionId: secondVersion })
  })

  it('rejects a multipart object whose manifest does not match its parts', async () => {
    const directory = await createTemporaryDirectory()
    const storage = new FilesystemObjectStorage(path.join(directory, 'server-data'))
    const archive = Buffer.from('synthetic-corrupt-payload')
    const upload = await storage.createMultipartUpload('uploads/synthetic-account/corrupt.zip', {
      httpMetadata: { contentType: 'application/zip' },
      customMetadata: {
        manifestSha256: 'a'.repeat(64),
        expectedBytes: String(archive.byteLength),
        uploadId: 'synthetic-upload',
      },
    })
    const part = await upload.uploadPart(1, archive)

    await expect(upload.complete([{ partNumber: 1, etag: part.etag }])).rejects.toThrow('MULTIPART_OBJECT_VALIDATION_FAILED')
    expect(await storage.head('uploads/synthetic-account/corrupt.zip')).toBeNull()
  })
})
