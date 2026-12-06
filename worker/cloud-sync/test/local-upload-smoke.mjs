import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { zipSync, strToU8 } from 'fflate'

const baseUrl = (process.env.CLOUD_SYNC_TEST_URL ?? 'http://127.0.0.1:8792').replace(/\/$/, '')
const token = process.env.CLOUD_SYNC_TEST_TOKEN

assert.ok(token, 'Set CLOUD_SYNC_TEST_TOKEN to the same local-only token from worker/cloud-sync/.dev.vars')

const appOrigin = 'http://localhost:5173'
const authHeaders = { authorization: `Bearer ${token}`, origin: appOrigin }
const jsonHeaders = { ...authHeaders, 'content-type': 'application/json' }

const preflight = await fetch(`${baseUrl}/v1/uploads`, {
  method: 'OPTIONS',
  headers: {
    origin: appOrigin,
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'authorization,content-type,x-chunk-sha256',
  },
})
assert.equal(preflight.status, 204)
assert.equal(preflight.headers.get('access-control-allow-origin'), appOrigin)
assert.equal(preflight.headers.get('access-control-allow-headers'), 'Authorization, Content-Type, X-Chunk-SHA256')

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

const incompleteManifest = await fetch(`${baseUrl}/v1/snapshots/${upload.uploadId}`, { headers: authHeaders })
assert.equal(incompleteManifest.status, 404, 'an incomplete upload must not appear as a recoverable snapshot')
const incompleteDownload = await fetch(`${baseUrl}/v1/snapshots/${upload.uploadId}/download`, { headers: authHeaders })
assert.equal(incompleteDownload.status, 404, 'an incomplete upload must never return archive bytes')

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

const snapshots = await readJson(await fetch(`${baseUrl}/v1/snapshots`, { headers: authHeaders }))
assert.ok(snapshots.snapshots.some((snapshot) => snapshot.snapshotId === upload.uploadId))

const manifest = await readJson(await fetch(`${baseUrl}/v1/snapshots/${upload.uploadId}`, { headers: authHeaders }))
assert.equal(manifest.partSha256[0], digest)
assert.equal(manifest.manifestSha256, upload.manifestSha256)

const downloadResponse = await fetch(`${baseUrl}/v1/snapshots/${upload.uploadId}/download`, { headers: authHeaders })
assert.equal(downloadResponse.status, 200)
assert.equal(downloadResponse.headers.get('content-type'), 'application/zip')
assert.equal(downloadResponse.headers.get('x-snapshot-id'), upload.uploadId)
assert.match(downloadResponse.headers.get('access-control-expose-headers') ?? '', /X-Manifest-Sha256/i)
assert.deepEqual(Buffer.from(await downloadResponse.arrayBuffer()), Buffer.from(archive))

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
const cancelledDownload = await fetch(`${baseUrl}/v1/snapshots/${cancelled.upload.uploadId}/download`, { headers: authHeaders })
assert.equal(cancelledDownload.status, 404, 'a cancelled upload must never be downloadable')

const missingSnapshot = await fetch(`${baseUrl}/v1/snapshots/00000000-0000-4000-8000-000000000000/download`, {
  headers: authHeaders,
})
assert.equal(missingSnapshot.status, 404, 'unknown snapshot IDs must not reveal object keys or bytes')

const finalQuota = await readJson(await fetch(`${baseUrl}/v1/quota`, { headers: authHeaders }))
assert.equal(finalQuota.storageBytes, quotaAfterCompletion.storageBytes)
assert.equal(finalQuota.reservedBytes, quotaAfterCompletion.reservedBytes)

console.log(`Local snapshot smoke passed: ${archive.byteLength} synthetic ZIP bytes, checksum rejection, retry, completion, listing, manifest, exact download, cancellation, and quota release.`)
