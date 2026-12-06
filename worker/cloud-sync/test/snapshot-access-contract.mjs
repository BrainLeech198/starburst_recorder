import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { downloadSnapshot, getChangeBatchManifest, getSnapshotManifest, listSnapshots } from '../src/snapshots.js'

const partSha256 = ['a'.repeat(64)]
const byteLength = 3
const partSize = 8 * 1024 * 1024
const manifestSha256 = createHash('sha256')
  .update(JSON.stringify({ version: 1, byteLength, partSize, partHashes: partSha256 }))
  .digest('hex')

const rows = [
  {
    id: 'snapshot-account-a',
    account_id: 'account-a',
    slot: 'instant',
    object_key: 'uploads/account-a/snapshot-account-a.zip',
    expected_bytes: byteLength,
    part_size: partSize,
    part_count: 1,
    part_hashes_json: JSON.stringify(partSha256),
    manifest_sha256: manifestSha256,
    object_etag: '"etag-a"',
    created_at: 1,
    completed_at: 2,
    source_epoch: 2,
    committed_revision: 7,
    status: 'completed',
    archive_kind: 'snapshot',
  },
  {
    id: 'snapshot-account-b',
    account_id: 'account-b',
    slot: 'manual',
    object_key: 'uploads/account-b/snapshot-account-b.zip',
    expected_bytes: byteLength,
    part_size: partSize,
    part_count: 1,
    part_hashes_json: JSON.stringify(partSha256),
    manifest_sha256: manifestSha256,
    object_etag: '"etag-b"',
    created_at: 1,
    completed_at: 2,
    source_epoch: 1,
    committed_revision: 2,
    status: 'completed',
    archive_kind: 'snapshot',
  },
  {
    id: 'change-account-a',
    account_id: 'account-a',
    slot: 'instant',
    object_key: 'uploads/account-a/change-account-a.zip',
    expected_bytes: byteLength,
    part_size: partSize,
    part_count: 1,
    part_hashes_json: JSON.stringify(partSha256),
    manifest_sha256: manifestSha256,
    object_etag: '"etag-change"',
    created_at: 2,
    completed_at: 3,
    source_epoch: 2,
    committed_revision: 8,
    status: 'completed',
    archive_kind: 'changes',
  },
]

function createAccountScopedD1Mock() {
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              assert.match(sql, /account_id\s*=\s*\?/)
              assert.match(sql, /status\s*=\s*'completed'/)
              assert.match(sql, /archive_kind\s*=\s*'snapshot'/)
              const [accountId, limit] = values
              return {
                results: rows
                  .filter((row) => row.account_id === accountId && row.status === 'completed' && row.archive_kind === 'snapshot')
                  .slice(0, limit),
              }
            },
            async first() {
              assert.match(sql, /id\s*=\s*\?/)
              assert.match(sql, /account_id\s*=\s*\?/)
              assert.match(sql, /status\s*=\s*'completed'/)
              assert.match(sql, /archive_kind\s*=\s*\?/)
              const [snapshotId, accountId, archiveKind] = values
              return rows.find(
                (row) => row.id === snapshotId && row.account_id === accountId && row.status === 'completed' && row.archive_kind === archiveKind,
              ) ?? null
            },
            async run() {
              return { meta: { changes: 1 } }
            },
          }
        },
      }
    },
  }
}

test('snapshot listing and manifest lookup stay inside the authenticated account', async () => {
  const env = { DB: createAccountScopedD1Mock() }
  const accountAList = await listSnapshots(env, { accountId: 'account-a' })
  const accountA = await accountAList.json()
  assert.deepEqual(accountA.snapshots.map((item) => item.snapshotId), ['snapshot-account-a'])
  assert.deepEqual(
    { sourceEpoch: accountA.snapshots[0].sourceEpoch, revision: accountA.snapshots[0].revision },
    { sourceEpoch: 2, revision: 7 },
  )

  const crossAccount = await getSnapshotManifest(env, { accountId: 'account-b' }, 'snapshot-account-a')
  assert.equal(crossAccount.status, 404)
  assert.deepEqual(await crossAccount.json(), {
    error: { code: 'snapshot_not_found', message: '备份不存在或尚未完成。' },
  })

  const ownManifest = await getSnapshotManifest(env, { accountId: 'account-a' }, 'snapshot-account-a')
  assert.equal(ownManifest.status, 200)
  const ownManifestBody = await ownManifest.json()
  assert.deepEqual(ownManifestBody.partSha256, partSha256)
  assert.deepEqual(
    { sourceEpoch: ownManifestBody.sourceEpoch, revision: ownManifestBody.revision },
    { sourceEpoch: 2, revision: 7 },
  )
  const changeManifest = await getChangeBatchManifest(env, { accountId: 'account-a' }, 'change-account-a')
  assert.equal(changeManifest.status, 200)
  const changeManifestBody = await changeManifest.json()
  assert.equal(changeManifestBody.snapshotId, 'change-account-a')
  assert.equal(changeManifestBody.revision, 8)
})

test('download refuses an object whose ETag differs from D1 and cancels its stream', async () => {
  let streamCancelled = false
  const body = new ReadableStream({
    cancel() {
      streamCancelled = true
    },
  })
  const env = {
    DB: createAccountScopedD1Mock(),
    OBJECT_STORAGE_PROVIDER: 'r2',
    SNAPSHOTS: {
      async get() {
        return {
          body,
          size: byteLength,
          httpEtag: '"unexpected-etag"',
          customMetadata: {
            manifestSha256,
            expectedBytes: String(byteLength),
            uploadId: 'snapshot-account-a',
          },
        }
      },
    },
  }

  const response = await downloadSnapshot(env, { accountId: 'account-a' }, 'snapshot-account-a')
  assert.equal(response.status, 503)
  assert.equal(streamCancelled, true)
})
