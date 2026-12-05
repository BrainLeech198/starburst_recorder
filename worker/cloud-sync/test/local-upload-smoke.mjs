import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { zipSync, strToU8 } from 'fflate'

const baseUrl = (process.env.CLOUD_SYNC_TEST_URL ?? 'http://127.0.0.1:8792').replace(/\/$/, '')
const token = process.env.CLOUD_SYNC_TEST_TOKEN

assert.ok(token, 'Set CLOUD_SYNC_TEST_TOKEN to the same local-only token from worker/cloud-sync/.dev.vars')

const authHeaders = { authorization: `Bearer ${token}` }
const jsonHeaders = { ...authHeaders, 'content-type': 'application/json' }

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

async function readJson(response) {
  const text = await response.text()
  let body
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  assert.ok(response.ok, `${response.status} ${response.statusText}: ${JSON.stringify(body)}`)
  return body
}

async function beginUpload(bytes) {
  const digest = sha256(bytes)
  const response = await fetch(`${baseUrl}/v1/uploads`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ slot: 'instant', byteLength: bytes.byteLength, partSha256: [digest] }),
  })
  return { upload: await readJson(response), digest }
}

const archive = zipSync({
  'manifest.json': strToU8(JSON.stringify({ format: 'cloud-sync-smoke', version: 1 })),
  'records/example.txt': strToU8('Synthetic record. No personal data.'),
})

const initialQuota = await readJson(await fetch(`${baseUrl}/v1/quota`, { headers: authHeaders }))
const { upload, digest } = await beginUpload(archive)
assert.equal(upload.partCount, 1, 'the synthetic ZIP should fit in one part')

const corrupted = archive.slice()
corrupted[0] ^= 0xff
const badPartResponse = await fetch(`${baseUrl}/v1/uploads/${upload.uploadId}/parts/1`, {
  method: 'PUT',
  headers: { ...authHeaders, 'x-chunk-sha256': digest },
  body: corrupted,
})
assert.equal(badPartResponse.status, 400, 'a corrupted part must be rejected before it reaches R2')

const partUrl = `${baseUrl}/v1/uploads/${upload.uploadId}/parts/1`
const uploadPart = () => fetch(partUrl, {
  method: 'PUT',
  headers: { ...authHeaders, 'x-chunk-sha256': digest },
  body: archive,
})

const firstPart = await readJson(await uploadPart())
const retriedPart = await readJson(await uploadPart())
assert.equal(retriedPart.alreadyUploaded, true, 'retrying an acknowledged part must not write it twice')
assert.equal(retriedPart.etag, firstPart.etag)

const completed = await readJson(await fetch(`${baseUrl}/v1/uploads/${upload.uploadId}/complete`, {
  method: 'POST',
  headers: authHeaders,
}))
assert.equal(completed.snapshotId, upload.uploadId)

const completedState = await readJson(await fetch(`${baseUrl}/v1/uploads/${upload.uploadId}`, { headers: authHeaders }))
assert.equal(completedState.status, 'completed')

const quotaAfterCompletion = await readJson(await fetch(`${baseUrl}/v1/quota`, { headers: authHeaders }))
assert.equal(quotaAfterCompletion.storageBytes, initialQuota.storageBytes + archive.byteLength)
assert.equal(quotaAfterCompletion.reservedBytes, initialQuota.reservedBytes)

const cancelled = await beginUpload(archive)
const abortResponse = await fetch(`${baseUrl}/v1/uploads/${cancelled.upload.uploadId}`, {
  method: 'DELETE',
  headers: authHeaders,
})
assert.equal(abortResponse.status, 204)

const cancelledState = await readJson(await fetch(`${baseUrl}/v1/uploads/${cancelled.upload.uploadId}`, { headers: authHeaders }))
assert.equal(cancelledState.status, 'aborted')

const finalQuota = await readJson(await fetch(`${baseUrl}/v1/quota`, { headers: authHeaders }))
assert.equal(finalQuota.storageBytes, quotaAfterCompletion.storageBytes)
assert.equal(finalQuota.reservedBytes, quotaAfterCompletion.reservedBytes)

console.log(`Local upload smoke passed: ${archive.byteLength} synthetic ZIP bytes, checksum rejection, idempotent retry, completion, cancellation, and quota release.`)
