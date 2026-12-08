import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { cleanupExpiredSnapshots, getChangeBatchManifest, getSnapshotManifest } from '../src/snapshots.js'
import { completeUpload as finishUpload } from '../src/uploads.js'
import cloudSyncWorker from '../src/index.js'
import {
  createScheduledRecoveryPoints,
  getRecoveryPointManifest,
  listRecoveryPointBatches,
  scheduledRecoveryPointPlan,
} from '../src/recoveryPoints.js'

const MIGRATIONS = new URL('../migrations/', import.meta.url)
const partSha256 = ['a'.repeat(64)]
const manifestSha256 = createHash('sha256')
  .update(JSON.stringify({ version: 1, byteLength: 3, partSize: 8388608, partHashes: partSha256 }))
  .digest('hex')

function createD1() {
  const sqlite = new DatabaseSync(':memory:')
  const filenames = readdirSync(MIGRATIONS).filter((name) => /^\d+_.+\.sql$/.test(name)).sort()
  for (const filename of filenames) sqlite.exec(readFileSync(new URL(filename, MIGRATIONS), 'utf8'))

  return {
    sqlite,
    binding: {
      prepare(sql) {
        const execute = (values) => ({
          async first() { return sqlite.prepare(sql).get(...values) ?? null },
          async all() { return { results: sqlite.prepare(sql).all(...values) } },
          async run() {
            const result = sqlite.prepare(sql).run(...values)
            return { meta: { changes: Number(result.changes) } }
          },
        })
        return {
          ...execute([]),
          bind(...values) { return execute(values) },
        }
      },
    },
  }
}

function insertAccount(sqlite, accountId, deviceId) {
  sqlite.prepare(
    `INSERT INTO cloud_accounts (
       id, identity_key, identity_type, created_at, last_authenticated_at,
       primary_device_id, source_epoch, revision
     ) VALUES (?, ?, 'email', 1, 1, ?, 1, 0)`,
  ).run(accountId, accountId.padEnd(64, 'a').slice(0, 64), deviceId)
}

function completeUpload(sqlite, { id, accountId = 'account-a', deviceId = 'device-a', baseRevision, archiveKind = 'snapshot', completedAt, objectVersionId = null }) {
  sqlite.prepare(
    `INSERT INTO snapshot_uploads (
       id, account_id, device_id, slot, object_key, expected_bytes, part_size,
       part_count, part_hashes_json, manifest_sha256, status, created_at, cleanup_after,
       source_epoch, base_revision, archive_kind
     ) VALUES (?, ?, ?, ?, ?, 3, 8388608, 1, ?, ?, 'uploading', ?, ?, 1, ?, ?)`,
  ).run(
    id,
    accountId,
    deviceId,
    archiveKind === 'snapshot' ? 'instant' : 'instant',
    `uploads/${accountId}/${id}.zip`,
    JSON.stringify(partSha256),
    manifestSha256,
    completedAt - 1,
    completedAt + 100000,
    baseRevision,
    archiveKind,
  )
  sqlite.prepare('UPDATE snapshot_uploads SET status = ?, completed_at = ?, object_etag = ?, object_version_id = ? WHERE id = ?')
    .run('completed', completedAt, `etag-${id}`, objectVersionId, id)
}

function insertPendingUpload(sqlite, { id, versionId }) {
  sqlite.prepare(
    `INSERT INTO snapshot_uploads (
       id, account_id, device_id, slot, object_key, expected_bytes, part_size,
       part_count, part_hashes_json, manifest_sha256, status, created_at, cleanup_after,
       source_epoch, base_revision, archive_kind, multipart_upload_id
     ) VALUES (?, 'account-a', 'device-a', 'instant', ?, 3, 8388608, 1, ?, ?, 'uploading', 1, 9999999999999, 1, 0, 'snapshot', 'multipart-a')`,
  ).run(id, `uploads/account-a/${id}.zip`, JSON.stringify(partSha256), manifestSha256)
  sqlite.prepare(
    `INSERT INTO snapshot_upload_parts (
       upload_id, part_number, sha256, size_bytes, etag, status, lock_until, updated_at
     ) VALUES (?, 1, ?, 3, 'part-etag', 'uploaded', 0, 1)`,
  ).run(id, partSha256[0])
  return versionId
}

test('Beijing schedule uses the fixed UTC+8 points and keeps only the five selected windows', () => {
  const midnight = scheduledRecoveryPointPlan(Date.parse('2026-12-06T16:00:00.000Z'))
  assert.equal(midnight.scheduledAt, Date.parse('2026-12-06T16:00:00.000Z'))
  assert.deepEqual(midnight.retainedScheduledAt.map((time) => new Date(time).toISOString()), [
    '2026-12-04T04:00:00.000Z',
    '2026-12-05T04:00:00.000Z',
    '2026-12-06T04:00:00.000Z',
    '2026-12-06T16:00:00.000Z',
  ])

  const noon = scheduledRecoveryPointPlan(Date.parse('2026-12-07T04:00:00.000Z'))
  assert.equal(noon.retainedScheduledAt.length, 5)
  assert.throws(() => scheduledRecoveryPointPlan(Date.parse('2026-12-07T05:00:00.000Z')))
})

test('remote Worker Cron runs at Beijing midnight and noon', () => {
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
  assert.equal(config.workers_dev, false)
  assert.equal(config.preview_urls, false)
  assert.deepEqual(config.triggers?.crons, ['0 4,16 * * *'])
})

test('scheduled recovery point references a complete baseline and contiguous deltas; cleanup preserves both', async () => {
  const { sqlite, binding: DB } = createD1()
  insertAccount(sqlite, 'account-a', 'device-a')
  insertAccount(sqlite, 'account-b', 'device-b')
  completeUpload(sqlite, { id: 'baseline-a', accountId: 'account-a', deviceId: 'device-a', baseRevision: 0, completedAt: 100 })
  completeUpload(sqlite, { id: 'delta-a-2', accountId: 'account-a', deviceId: 'device-a', baseRevision: 1, archiveKind: 'changes', completedAt: 200 })

  const scheduledTime = Date.parse('2026-12-06T16:00:00.000Z')
  const created = await createScheduledRecoveryPoints({ DB }, scheduledTime, scheduledTime + 1)
  assert.deepEqual(created, { scheduledAt: scheduledTime, considered: 2, created: 1 })

  const points = sqlite.prepare('SELECT * FROM cloud_recovery_points ORDER BY kind, scheduled_at').all()
  const scheduled = points.find((point) => point.kind === 'scheduled')
  const instant = points.find((point) => point.point_key === 'instant')
  assert.equal(instant.target_revision, 2, 'incremental completion advances the instant point')
  assert.equal(scheduled.baseline_snapshot_id, 'baseline-a')
  assert.equal(scheduled.base_revision, 1)
  assert.equal(scheduled.target_revision, 2)

  const session = { accountId: 'account-a' }
  const manifestResponse = await getRecoveryPointManifest({ DB }, session, scheduled.id, scheduledTime)
  assert.equal(manifestResponse.status, 200)
  const manifest = await manifestResponse.json()
  assert.equal(manifest.baseline.snapshotId, 'baseline-a')
  assert.equal(manifest.revision, 2)

  const batchesResponse = await listRecoveryPointBatches({ DB }, session, scheduled.id, 1, scheduledTime)
  assert.equal(batchesResponse.status, 200)
  assert.deepEqual((await batchesResponse.json()).batches.map((batch) => batch.uploadId), ['delta-a-2'])

  sqlite.prepare('UPDATE cloud_change_batches SET retired_at = 300 WHERE upload_id = ?').run('delta-a-2')
  sqlite.prepare('UPDATE snapshot_uploads SET replaced_at = 300, trash_until = 1 WHERE id = ?').run('baseline-a')
  assert.equal((await getSnapshotManifest({ DB }, session, 'baseline-a')).status, 200)
  assert.equal((await getChangeBatchManifest({ DB }, session, 'delta-a-2')).status, 200)
  assert.equal((await getRecoveryPointManifest({ DB }, { accountId: 'account-b' }, scheduled.id, scheduledTime)).status, 404)
  const storageCalls = []
  const env = {
    DB,
    OBJECT_STORAGE_PROVIDER: 'r2',
    SNAPSHOTS: {
      async head(key) { storageCalls.push(`head:${key}`); return null },
      async delete(key) { storageCalls.push(`delete:${key}`) },
    },
  }
  await cleanupExpiredSnapshots(env, 1000)
  assert.deepEqual(storageCalls, [], 'active recovery points pin the baseline and delta objects')
  assert.equal(sqlite.prepare('SELECT purged_at FROM snapshot_uploads WHERE id = ?').get('baseline-a').purged_at, null)
  assert.equal(sqlite.prepare('SELECT purged_at FROM snapshot_uploads WHERE id = ?').get('delta-a-2').purged_at, null)

  sqlite.close()
})

test('scheduled recovery point is omitted when a revision in its baseline chain is missing', async () => {
  const { sqlite, binding: DB } = createD1()
  insertAccount(sqlite, 'account-a', 'device-a')
  completeUpload(sqlite, { id: 'baseline-a', baseRevision: 0, completedAt: 100 })
  sqlite.prepare('UPDATE cloud_accounts SET revision = 3 WHERE id = ?').run('account-a')

  const scheduledTime = Date.parse('2026-12-06T16:00:00.000Z')
  const result = await createScheduledRecoveryPoints({ DB }, scheduledTime, scheduledTime + 1)
  assert.equal(result.created, 0)
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM cloud_recovery_points WHERE kind = 'scheduled'").get().count, 0)
  sqlite.close()
})

test('remote scheduled handler creates the Beijing recovery point idempotently while disabled mode stays inert', async () => {
  const { sqlite, binding: DB } = createD1()
  const now = Date.now()
  insertAccount(sqlite, 'account-a', 'device-a')
  completeUpload(sqlite, { id: 'baseline-a', baseRevision: 0, completedAt: now })

  const controller = { scheduledTime: Date.parse('2026-12-08T16:00:00.000Z') }
  const env = { DB, OBJECT_STORAGE_PROVIDER: 'b2' }
  const countScheduled = () => sqlite.prepare(
    "SELECT COUNT(*) AS count FROM cloud_recovery_points WHERE kind = 'scheduled'",
  ).get().count

  await cloudSyncWorker.scheduled(controller, { ...env, CLOUD_SYNC_MODE: 'disabled' })
  assert.equal(countScheduled(), 0, 'disabled mode must not create recovery points')

  await cloudSyncWorker.scheduled(controller, { ...env, CLOUD_SYNC_MODE: 'remote' })
  assert.equal(countScheduled(), 1, 'remote mode must create the scheduled recovery point')

  await cloudSyncWorker.scheduled(controller, { ...env, CLOUD_SYNC_MODE: 'remote' })
  assert.equal(countScheduled(), 1, 'retrying the same Cron timestamp must not duplicate the point')
  sqlite.close()
})

test('B2 cleanup permanently deletes the exact object version before releasing quota', async () => {
  const { sqlite, binding: DB } = createD1()
  insertAccount(sqlite, 'account-a', 'device-a')
  completeUpload(sqlite, {
    id: 'expired-b2-snapshot', baseRevision: 0, completedAt: 100,
    objectVersionId: 'b2-version-789',
  })
  sqlite.prepare('DELETE FROM cloud_recovery_points WHERE account_id = ?').run('account-a')
  sqlite.prepare('UPDATE snapshot_uploads SET replaced_at = 200, trash_until = 300 WHERE id = ?').run('expired-b2-snapshot')

  const calls = []
  let versionExists = true
  const env = {
    DB,
    OBJECT_STORAGE_PROVIDER: 'r2',
    SNAPSHOTS: {
      requiresVersionId: true,
      async head(key, versionId) {
        calls.push(`head:${key}:${versionId}`)
        assert.equal(versionId, 'b2-version-789')
        return versionExists ? { size: 3 } : null
      },
      async delete(key, versionId) {
        calls.push(`delete:${key}:${versionId}`)
        assert.equal(versionId, 'b2-version-789')
        versionExists = false
      },
    },
  }
  await cleanupExpiredSnapshots(env, 1000)

  assert.deepEqual(calls, [
    'head:uploads/account-a/expired-b2-snapshot.zip:b2-version-789',
    'delete:uploads/account-a/expired-b2-snapshot.zip:b2-version-789',
    'head:uploads/account-a/expired-b2-snapshot.zip:b2-version-789',
  ])
  assert.equal(sqlite.prepare('SELECT purged_at FROM snapshot_uploads WHERE id = ?').get('expired-b2-snapshot').purged_at, 1000)
  assert.equal(sqlite.prepare('SELECT stored_bytes FROM account_storage_usage WHERE singleton = 1').get().stored_bytes, 0)
  sqlite.close()
})

test('B2 cleanup retains quota if an object has no recorded version ID', async () => {
  const { sqlite, binding: DB } = createD1()
  insertAccount(sqlite, 'account-a', 'device-a')
  completeUpload(sqlite, { id: 'missing-version-snapshot', baseRevision: 0, completedAt: 100 })
  sqlite.prepare('DELETE FROM cloud_recovery_points WHERE account_id = ?').run('account-a')
  sqlite.prepare('UPDATE snapshot_uploads SET replaced_at = 200, trash_until = 300 WHERE id = ?').run('missing-version-snapshot')

  const calls = []
  await cleanupExpiredSnapshots({
    DB,
    OBJECT_STORAGE_PROVIDER: 'r2',
    SNAPSHOTS: {
      requiresVersionId: true,
      async head() { calls.push('head'); return { size: 3 } },
      async delete() { calls.push('delete') },
    },
  }, 1000)

  assert.deepEqual(calls, [])
  assert.equal(sqlite.prepare('SELECT purged_at FROM snapshot_uploads WHERE id = ?').get('missing-version-snapshot').purged_at, null)
  assert.equal(sqlite.prepare('SELECT stored_bytes FROM account_storage_usage WHERE singleton = 1').get().stored_bytes, 3)
  sqlite.close()
})

test('B2 completion pins the multipart result version in D1 before committing the snapshot', async () => {
  const { sqlite, binding: DB } = createD1()
  insertAccount(sqlite, 'account-a', 'device-a')
  const uploadId = 'b2-complete-version'
  const versionId = insertPendingUpload(sqlite, { id: uploadId, versionId: 'b2-version-completed' })
  const requests = []
  const env = {
    DB,
    OBJECT_STORAGE_PROVIDER: 'b2',
    B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
    B2_BUCKET: 'starburst-private-test',
    B2_REGION: 'us-west-004',
    B2_KEY_ID: 'synthetic-key-id',
    B2_APPLICATION_KEY: 'synthetic-application-key',
  }

  const originalFetch = globalThis.fetch
  globalThis.fetch = async (request) => {
    const url = new URL(request.url)
    requests.push({
      method: request.method,
      uploadId: url.searchParams.get('uploadId'),
      versionId: url.searchParams.get('versionId'),
    })
    if (request.method === 'HEAD' && url.searchParams.has('versionId')) {
      return new Response('', { headers: {
        'content-length': '3',
        etag: '"b2-etag"',
        'x-amz-version-id': versionId,
        'x-amz-meta-manifestsha256': manifestSha256,
        'x-amz-meta-expectedbytes': '3',
        'x-amz-meta-uploadid': uploadId,
      } })
    }
    if (request.method === 'HEAD') return new Response('', { status: 404 })
    return new Response('<CompleteMultipartUploadResult/>', { headers: { 'x-amz-version-id': versionId } })
  }

  try {
    const response = await finishUpload(env, { accountId: 'account-a' }, uploadId)
    assert.equal(response.status, 200)
    assert.deepEqual(requests, [
      { method: 'HEAD', uploadId: null, versionId: null },
      { method: 'POST', uploadId: 'multipart-a', versionId: null },
      { method: 'HEAD', uploadId: null, versionId },
    ])
    assert.equal(sqlite.prepare('SELECT object_version_id FROM snapshot_uploads WHERE id = ?').get(uploadId).object_version_id, versionId)
    assert.equal(sqlite.prepare('SELECT stored_bytes FROM account_storage_usage WHERE singleton = 1').get().stored_bytes, 3)
  } finally {
    globalThis.fetch = originalFetch
    sqlite.close()
  }
})

test('B2 completion keeps upload capacity reserved when the exact version cannot be verified', async () => {
  const { sqlite, binding: DB } = createD1()
  insertAccount(sqlite, 'account-a', 'device-a')
  const uploadId = 'b2-missing-exact-version'
  insertPendingUpload(sqlite, { id: uploadId, versionId: 'b2-version-unknown' })
  const env = {
    DB,
    OBJECT_STORAGE_PROVIDER: 'b2',
    B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
    B2_BUCKET: 'starburst-private-test',
    B2_REGION: 'us-west-004',
    B2_KEY_ID: 'synthetic-key-id',
    B2_APPLICATION_KEY: 'synthetic-application-key',
  }

  const originalFetch = globalThis.fetch
  globalThis.fetch = async (request) => {
    const url = new URL(request.url)
    if (request.method === 'HEAD' && url.searchParams.has('versionId')) {
      return new Response('', { headers: {
        'content-length': '3',
        etag: '"b2-etag"',
        'x-amz-meta-manifestsha256': manifestSha256,
        'x-amz-meta-expectedbytes': '3',
        'x-amz-meta-uploadid': uploadId,
      } })
    }
    if (request.method === 'HEAD') return new Response('', { status: 404 })
    return new Response('<CompleteMultipartUploadResult/>', { headers: { 'x-amz-version-id': 'b2-version-unknown' } })
  }

  try {
    const response = await finishUpload(env, { accountId: 'account-a' }, uploadId)
    assert.equal(response.status, 503)
    assert.equal(sqlite.prepare('SELECT status FROM snapshot_uploads WHERE id = ?').get(uploadId).status, 'finalizing')
    assert.equal(sqlite.prepare('SELECT stored_bytes FROM account_storage_usage WHERE singleton = 1').get().stored_bytes, 0)
    assert.equal(sqlite.prepare('SELECT reserved_bytes FROM account_storage_usage WHERE singleton = 1').get().reserved_bytes, 3)
  } finally {
    globalThis.fetch = originalFetch
    sqlite.close()
  }
})
