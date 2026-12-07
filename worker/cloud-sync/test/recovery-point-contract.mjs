import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { cleanupExpiredSnapshots, getChangeBatchManifest, getSnapshotManifest } from '../src/snapshots.js'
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

function completeUpload(sqlite, { id, accountId = 'account-a', deviceId = 'device-a', baseRevision, archiveKind = 'snapshot', completedAt }) {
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
  sqlite.prepare('UPDATE snapshot_uploads SET status = ?, completed_at = ?, object_etag = ? WHERE id = ?')
    .run('completed', completedAt, `etag-${id}`, id)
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
