import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { zipSync, strToU8 } from 'fflate'

const baseUrl = (process.env.CLOUD_SYNC_TEST_URL ?? 'http://127.0.0.1:8792').replace(/\/$/, '')
const token = process.env.CLOUD_SYNC_TEST_TOKEN

assert.ok(token, 'Set CLOUD_SYNC_TEST_TOKEN to the same local-only token from worker/cloud-sync/.dev.vars')

const appOrigin = 'http://localhost:5173'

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

const syntheticPhone = `+999${Date.now().toString().slice(-9)}`
const deviceId = crypto.randomUUID()
const otpRequestHeaders = { origin: appOrigin, 'content-type': 'application/json' }
const otpResponses = await Promise.all([1, 2].map(() => fetch(`${baseUrl}/v1/auth/otp/request`, {
  method: 'POST',
  headers: otpRequestHeaders,
  body: JSON.stringify({ phone: syntheticPhone }),
})))
const otpChallengeResponse = otpResponses.find((response) => response.status === 200)
const otpRateLimitedResponse = otpResponses.find((response) => response.status === 429)
assert.ok(otpChallengeResponse, 'one concurrent request should issue the challenge')
assert.ok(otpRateLimitedResponse, 'a concurrent duplicate must hit the resend limit')
assert.equal(otpRateLimitedResponse.headers.get('retry-after') !== null, true)
assert.equal((await otpRateLimitedResponse.json()).error.code, 'otp_rate_limited')
const challenge = await readJson(otpChallengeResponse)
assert.equal(challenge.delivery, 'local-mock')
assert.match(challenge.debugCode, /^\d{6}$/, 'local smoke requires LOCAL_OTP_DEBUG=true')

const invalidDeviceLogin = await fetch(`${baseUrl}/v1/auth/otp/verify`, {
  method: 'POST',
  headers: { origin: appOrigin, 'content-type': 'application/json' },
  body: JSON.stringify({
    phone: syntheticPhone,
    challengeId: challenge.challengeId,
    code: challenge.debugCode,
    deviceId: 'not-a-uuid',
    platform: 'web',
  }),
})
assert.equal(invalidDeviceLogin.status, 400, 'invalid device metadata must not consume a valid code')

const login = await readJson(await fetch(`${baseUrl}/v1/auth/otp/verify`, {
  method: 'POST',
  headers: { origin: appOrigin, 'content-type': 'application/json' },
  body: JSON.stringify({
    phone: syntheticPhone,
    challengeId: challenge.challengeId,
    code: challenge.debugCode,
    deviceId,
    deviceName: 'Synthetic smoke device',
    platform: 'desktop',
  }),
}))
assert.equal(login.deviceId, deviceId)
assert.ok(login.accessToken.length >= 40)

const authHeaders = { authorization: `Bearer ${login.accessToken}`, origin: appOrigin }
const jsonHeaders = { ...authHeaders, 'content-type': 'application/json' }
const currentSession = await readJson(await fetch(`${baseUrl}/v1/auth/session`, { headers: authHeaders }))
assert.equal(currentSession.accountId, login.accountId)
assert.equal(currentSession.deviceId, deviceId)

async function requestIdentityCode(channel, identifier, path = '/v1/auth/otp/request', headers = otpRequestHeaders) {
  return readJson(await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ channel, identifier }),
  }))
}

async function verifyIdentityCode(channel, identifier, challenge, path = '/v1/auth/otp/verify', headers = otpRequestHeaders) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      channel,
      identifier,
      challengeId: challenge.challengeId,
      code: challenge.debugCode,
      deviceId,
      deviceName: 'Synthetic smoke device',
      platform: 'desktop',
    }),
  })
}

const syntheticEmail = `linked-${Date.now()}@example.com`
const separateEmail = `separate-${Date.now()}@example.com`
const separateEmailChallenge = await requestIdentityCode('email', separateEmail)
const separateEmailLogin = await readJson(await verifyIdentityCode('email', separateEmail, separateEmailChallenge))
assert.notEqual(separateEmailLogin.accountId, login.accountId, 'unlinked email must get its own account')

const linkChallenge = await requestIdentityCode('email', syntheticEmail, '/v1/auth/identities/link/request', jsonHeaders)
const linkResponse = await verifyIdentityCode(
  'email',
  syntheticEmail,
  linkChallenge,
  '/v1/auth/identities/link/verify',
  jsonHeaders,
)
assert.equal(linkResponse.status, 200)
assert.deepEqual(await linkResponse.json(), { linked: true, channel: 'email' })
const secondEmailLink = await fetch(`${baseUrl}/v1/auth/identities/link/request`, {
  method: 'POST',
  headers: jsonHeaders,
  body: JSON.stringify({ channel: 'email', identifier: `another-${Date.now()}@example.com` }),
})
assert.equal(secondEmailLink.status, 409, 'an account can bind at most one identity for each channel')
assert.equal((await secondEmailLink.json()).error.code, 'identity_channel_already_bound')
const linkedIdentities = await readJson(await fetch(`${baseUrl}/v1/auth/identities`, { headers: authHeaders }))
assert.deepEqual(linkedIdentities.identities.map(({ channel }) => channel).sort(), ['email', 'phone'])

const reusedCode = await fetch(`${baseUrl}/v1/auth/otp/verify`, {
  method: 'POST',
  headers: { origin: appOrigin, 'content-type': 'application/json' },
  body: JSON.stringify({
    phone: syntheticPhone,
    challengeId: challenge.challengeId,
    code: challenge.debugCode,
    deviceId,
    platform: 'desktop',
  }),
})
assert.equal(reusedCode.status, 401, 'an OTP must be single-use')

const legacySession = await readJson(await fetch(`${baseUrl}/v1/auth/session`, {
  headers: { authorization: `Bearer ${token}`, origin: appOrigin },
}))
assert.equal(legacySession.accountId, 'local-pilot-account', 'the old local smoke token remains compatible')

async function beginUpload(bytes, slot = 'instant', archiveKind = 'snapshot') {
  const digest = sha256(bytes)
  const deviceState = await readJson(await fetch(`${baseUrl}/v1/devices`, { headers: authHeaders }))
  const route = archiveKind === 'changes' ? '/v1/sync/batches/uploads' : '/v1/uploads'
  const response = await fetch(`${baseUrl}${route}`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      slot,
      ...(archiveKind === 'changes' ? { archiveKind } : {}),
      sourceEpoch: deviceState.sourceEpoch,
      baseRevision: deviceState.revision,
      byteLength: bytes.byteLength,
      partSha256: [digest],
    }),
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
assert.equal(completed.revision, 1, 'accepted snapshots advance the account revision')

const staleUpload = await fetch(`${baseUrl}/v1/uploads`, {
  method: 'POST',
  headers: jsonHeaders,
  body: JSON.stringify({
    slot: 'instant', sourceEpoch: 1, baseRevision: 0,
    byteLength: archive.byteLength, partSha256: [sha256(archive)],
  }),
})
assert.equal(staleUpload.status, 409, 'a stale primary source cannot create a replacement snapshot')
assert.equal((await staleUpload.json()).error.code, 'source_state_changed')

const rotated = await beginUpload(archive)
const rotatedPart = await fetch(`${baseUrl}/v1/uploads/${rotated.upload.uploadId}/parts/1`, {
  method: 'PUT', headers: { ...authHeaders, 'x-chunk-sha256': rotated.digest }, body: archive,
})
assert.equal(rotatedPart.status, 200)
const rotatedComplete = await readJson(await fetch(`${baseUrl}/v1/uploads/${rotated.upload.uploadId}/complete`, {
  method: 'POST', headers: authHeaders,
}))
assert.equal(rotatedComplete.revision, 2)

const snapshots = await readJson(await fetch(`${baseUrl}/v1/snapshots`, { headers: authHeaders }))
assert.deepEqual(snapshots.snapshots.map((snapshot) => snapshot.snapshotId), [rotated.upload.uploadId])
const trash = await readJson(await fetch(`${baseUrl}/v1/snapshots/trash`, { headers: authHeaders }))
assert.ok(trash.snapshots.some((snapshot) => snapshot.snapshotId === upload.uploadId))
assert.equal((await fetch(`${baseUrl}/v1/snapshots/${upload.uploadId}`, { headers: authHeaders })).status, 404)
const trashManifest = await readJson(await fetch(`${baseUrl}/v1/snapshots/trash/${upload.uploadId}`, { headers: authHeaders }))
assert.equal(trashManifest.partSha256[0], digest)
const trashDownload = await fetch(`${baseUrl}/v1/snapshots/trash/${upload.uploadId}/download`, { headers: authHeaders })
assert.equal(trashDownload.status, 200)
assert.deepEqual(Buffer.from(await trashDownload.arrayBuffer()), Buffer.from(archive))

const manifest = await readJson(await fetch(`${baseUrl}/v1/snapshots/${rotated.upload.uploadId}`, { headers: authHeaders }))
assert.equal(manifest.partSha256[0], rotated.digest)
assert.equal(manifest.manifestSha256, rotated.upload.manifestSha256)

const downloadResponse = await fetch(`${baseUrl}/v1/snapshots/${rotated.upload.uploadId}/download`, { headers: authHeaders })
assert.equal(downloadResponse.status, 200)
assert.equal(downloadResponse.headers.get('content-type'), 'application/zip')
assert.equal(downloadResponse.headers.get('x-snapshot-id'), rotated.upload.uploadId)
assert.match(downloadResponse.headers.get('access-control-expose-headers') ?? '', /X-Manifest-Sha256/i)
assert.deepEqual(Buffer.from(await downloadResponse.arrayBuffer()), Buffer.from(archive))

const completedState = await readJson(await fetch(`${baseUrl}/v1/uploads/${rotated.upload.uploadId}`, { headers: authHeaders }))
assert.equal(completedState.status, 'completed')

const quotaAfterCompletion = await readJson(await fetch(`${baseUrl}/v1/quota`, { headers: authHeaders }))
assert.equal(quotaAfterCompletion.storageBytes, initialQuota.storageBytes + archive.byteLength * 2)
assert.equal(quotaAfterCompletion.reservedBytes, initialQuota.reservedBytes)

const changeArchive = zipSync({
  'manifest.json': strToU8(JSON.stringify({ format: 'cloud-sync-smoke-change', version: 1 })),
  'changes/one.json': strToU8(JSON.stringify({ text: 'Synthetic delta only.' })),
})
const change = await beginUpload(changeArchive, 'instant', 'changes')
assert.equal(change.upload.archiveKind, 'changes')
const changePart = await fetch(`${baseUrl}/v1/uploads/${change.upload.uploadId}/parts/1`, {
  method: 'PUT', headers: { ...authHeaders, 'x-chunk-sha256': change.digest }, body: changeArchive,
})
assert.equal(changePart.status, 200)
const changeComplete = await readJson(await fetch(`${baseUrl}/v1/uploads/${change.upload.uploadId}/complete`, {
  method: 'POST', headers: authHeaders,
}))
assert.equal(changeComplete.archiveKind, 'changes')
assert.equal(changeComplete.revision, 3)
const changePage = await readJson(await fetch(`${baseUrl}/v1/sync/batches?afterRevision=2`, { headers: authHeaders }))
assert.equal(changePage.batches.length, 1)
assert.equal(changePage.batches[0].uploadId, change.upload.uploadId)
const changeManifest = await readJson(await fetch(`${baseUrl}/v1/sync/batches/${change.upload.uploadId}`, { headers: authHeaders }))
assert.equal(changeManifest.partSha256[0], change.digest)
const changeDownload = await fetch(`${baseUrl}/v1/sync/batches/${change.upload.uploadId}/download`, { headers: authHeaders })
assert.equal(changeDownload.status, 200)
assert.deepEqual(Buffer.from(await changeDownload.arrayBuffer()), Buffer.from(changeArchive))

const newBaseline = await beginUpload(archive, 'manual')
await readJson(await fetch(`${baseUrl}/v1/uploads/${newBaseline.upload.uploadId}/parts/1`, {
  method: 'PUT', headers: { ...authHeaders, 'x-chunk-sha256': newBaseline.digest }, body: archive,
}))
const baselineComplete = await readJson(await fetch(`${baseUrl}/v1/uploads/${newBaseline.upload.uploadId}/complete`, {
  method: 'POST', headers: authHeaders,
}))
assert.equal(baselineComplete.revision, 4)
const retiredChain = await fetch(`${baseUrl}/v1/sync/batches?afterRevision=2`, { headers: authHeaders })
assert.equal(retiredChain.status, 409, 'a new complete snapshot makes older deltas unnecessary and requires a full reload')
assert.equal((await retiredChain.json()).error.code, 'full_snapshot_required')
const activeSnapshots = await readJson(await fetch(`${baseUrl}/v1/snapshots`, { headers: authHeaders }))
assert.equal(activeSnapshots.snapshots.some((snapshot) => snapshot.snapshotId === change.upload.uploadId), false)
const quotaAfterBaseline = await readJson(await fetch(`${baseUrl}/v1/quota`, { headers: authHeaders }))
assert.equal(quotaAfterBaseline.storageBytes, quotaAfterCompletion.storageBytes + changeArchive.byteLength + archive.byteLength)
const cleanup = await fetch(`${baseUrl}/cdn-cgi/local/scheduled`)
assert.equal(cleanup.status, 200, 'the local scheduled handler should run retired batch cleanup')
const quotaAfterCleanup = await readJson(await fetch(`${baseUrl}/v1/quota`, { headers: authHeaders }))
assert.equal(quotaAfterCleanup.storageBytes, quotaAfterBaseline.storageBytes - changeArchive.byteLength)
assert.equal((await fetch(`${baseUrl}/v1/sync/batches/${change.upload.uploadId}`, { headers: authHeaders })).status, 404)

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
assert.equal(finalQuota.storageBytes, quotaAfterCleanup.storageBytes)
assert.equal(finalQuota.reservedBytes, quotaAfterBaseline.reservedBytes)

const logout = await fetch(`${baseUrl}/v1/auth/logout`, { method: 'POST', headers: authHeaders })
assert.equal(logout.status, 204)
const expiredSession = await fetch(`${baseUrl}/v1/auth/session`, { headers: authHeaders })
assert.equal(expiredSession.status, 401, 'a logged-out bearer token must stop working immediately')

console.log(`Local auth + archive smoke passed: OTP issue/login/single-use/logout, source revision guard, ${archive.byteLength} synthetic ZIP bytes, checksum rejection, retry, snapshot rotation/trash, delta upload/index/download and baseline compaction, cancellation, and quota accounting.`)
