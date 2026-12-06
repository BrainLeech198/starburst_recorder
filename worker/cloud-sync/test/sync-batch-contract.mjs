import assert from 'node:assert/strict'
import test from 'node:test'
import { listChangeBatches } from '../src/syncBatches.js'

function createDb({ revision = 3, batches = [] } = {}) {
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              assert.match(sql, /cloud_accounts/)
              assert.deepEqual(values, ['account-a'])
              return { source_epoch: 2, revision }
            },
            async all() {
              assert.match(sql, /cloud_change_batches/)
              assert.match(sql, /account_id\s*=\s*\?/)
              const [accountId, afterRevision, limit] = values
              assert.equal(accountId, 'account-a')
              return { results: batches.filter((batch) => batch.revision > afterRevision).slice(0, limit) }
            },
          }
        },
      }
    },
  }
}

const contiguous = [
  { revision: 2, upload_id: 'batch-2', source_epoch: 2, base_revision: 1, created_at: 20 },
  { revision: 3, upload_id: 'batch-3', source_epoch: 2, base_revision: 2, created_at: 30 },
]

test('batch index returns only the authenticated account chain after the requested revision', async () => {
  const response = await listChangeBatches({ DB: createDb({ batches: contiguous }) }, { accountId: 'account-a' }, 1)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    sourceEpoch: 2,
    revision: 3,
    afterRevision: 1,
    nextRevision: 3,
    hasMore: false,
    batches: [
      { revision: 2, uploadId: 'batch-2', sourceEpoch: 2, baseRevision: 1, createdAt: 20 },
      { revision: 3, uploadId: 'batch-3', sourceEpoch: 2, baseRevision: 2, createdAt: 30 },
    ],
  })
})

test('batch index requires a full snapshot when revisions are missing', async () => {
  const response = await listChangeBatches({ DB: createDb({ batches: [contiguous[1]] }) }, { accountId: 'account-a' }, 1)
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.code, 'full_snapshot_required')
})

test('batch index rejects a local revision newer than the account revision', async () => {
  const response = await listChangeBatches({ DB: createDb({ revision: 3 }) }, { accountId: 'account-a' }, 4)
  assert.equal(response.status, 409)
  assert.equal((await response.json()).error.code, 'remote_revision_ahead')
})
