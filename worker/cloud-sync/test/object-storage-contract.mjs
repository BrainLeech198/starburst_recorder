import assert from 'node:assert/strict'
import test from 'node:test'
import { B2SnapshotStorage } from '../src/objectStorage.js'

const credentials = {
  endpoint: 'https://s3.us-west-004.backblazeb2.com',
  bucket: 'starburst-private-test',
  region: 'us-west-004',
  keyId: 'synthetic-key-id',
  applicationKey: 'synthetic-application-key',
}

function response(body = '', status = 200, headers = {}) {
  return new Response(body, { status, headers })
}

test('B2 adapter signs and completes a multipart object then verifies metadata with HEAD', async () => {
  const calls = []
  const responses = [
    response('<InitiateMultipartUploadResult><UploadId>upload-123</UploadId></InitiateMultipartUploadResult>'),
    response('', 200, { etag: '"part-etag"' }),
    response('<CompleteMultipartUploadResult><ETag>"object-etag"</ETag></CompleteMultipartUploadResult>', 200, {
      'x-amz-version-id': 'b2-version-123',
    }),
    response('', 200, {
      'content-length': '3',
      etag: '"object-etag"',
      'x-amz-version-id': 'b2-version-123',
      'x-amz-meta-manifestsha256': 'a'.repeat(64),
      'x-amz-meta-expectedbytes': '3',
      'x-amz-meta-uploadid': 'snapshot-123',
    }),
    response('zip', 200, {
      'content-length': '3',
      etag: '"object-etag"',
      'x-amz-version-id': 'b2-version-123',
      'x-amz-meta-manifestsha256': 'a'.repeat(64),
      'x-amz-meta-expectedbytes': '3',
      'x-amz-meta-uploadid': 'snapshot-123',
    }),
  ]
  const storage = new B2SnapshotStorage({
    ...credentials,
    fetchImpl: async (request) => {
      calls.push({
        method: request.method,
        url: new URL(request.url),
        authorization: request.headers.get('authorization'),
        headers: request.headers,
        body: request.method === 'PUT' || request.method === 'POST' ? await request.text() : '',
      })
      return responses.shift()
    },
  })

  const multipart = await storage.createMultipartUpload('uploads/account/file+name.zip', {
    httpMetadata: { contentType: 'application/zip' },
    customMetadata: {
      manifestSha256: 'a'.repeat(64),
      expectedBytes: '3',
      uploadId: 'snapshot-123',
    },
  })
  assert.match(calls[0].authorization, /^AWS4-HMAC-SHA256 /)
  assert.equal(calls[0].headers.get('x-amz-meta-uploadid'), 'snapshot-123')
  assert.equal(calls[0].url.searchParams.has('uploads'), true)
  assert.equal(calls[0].url.pathname, '/starburst-private-test/uploads/account/file%2Bname.zip')

  const part = await multipart.uploadPart(1, new TextEncoder().encode('zip').buffer)
  assert.equal(part.etag, '"part-etag"')
  assert.equal(calls[1].url.searchParams.get('uploadId'), 'upload-123')
  assert.equal(calls[1].url.searchParams.get('partNumber'), '1')
  assert.equal(calls[1].body, 'zip')

  const completed = await multipart.complete([{ partNumber: 1, etag: part.etag }])
  assert.equal(completed, 'b2-version-123')
  assert.match(calls[2].body, /<ETag>&quot;part-etag&quot;<\/ETag>/)
  const object = await storage.head('uploads/account/file+name.zip', 'b2-version-123')
  assert.equal(calls[3].url.searchParams.get('versionId'), 'b2-version-123')
  assert.equal(object.size, 3)
  assert.equal(object.httpEtag, '"object-etag"')
  assert.equal(object.versionId, 'b2-version-123')
  assert.equal(object.customMetadata.uploadId, 'snapshot-123')
  const downloaded = await storage.get('uploads/account/file+name.zip', 'b2-version-123')
  assert.equal(calls[4].method, 'GET')
  assert.equal(calls[4].url.searchParams.get('versionId'), 'b2-version-123')
  assert.equal(await new Response(downloaded.body).text(), 'zip')
  assert.equal(downloaded.size, 3)
  assert.equal(calls.length, 5)
})

test('B2 abort treats an already expired multipart upload as safely aborted', async () => {
  const storage = new B2SnapshotStorage({
    ...credentials,
    fetchImpl: async () => response('<Error><Code>NoSuchUpload</Code></Error>', 404),
  })
  await assert.doesNotReject(storage.resumeMultipartUpload('uploads/a.zip', 'expired-upload').abort())
})

test('B2 download returns missing objects without exposing provider errors', async () => {
  const storage = new B2SnapshotStorage({ ...credentials, fetchImpl: async () => response('', 404) })
  assert.equal(await storage.get('uploads/missing.zip'), null)
})

test('B2 object download and delete pin an exact version instead of using the mutable object name', async () => {
  const calls = []
  const storage = new B2SnapshotStorage({
    ...credentials,
    fetchImpl: async (request) => {
      calls.push({ method: request.method, url: new URL(request.url) })
      return response('', request.method === 'DELETE' ? 200 : 404)
    },
  })
  await assert.rejects(storage.delete('uploads/account/expired.zip'), /MissingVersionId/)
  await storage.delete('uploads/account/expired.zip', 'b2-version-456')
  assert.equal(calls[0].method, 'DELETE')
  assert.equal(calls[0].url.pathname, '/starburst-private-test/uploads/account/expired.zip')
  assert.equal(calls[0].url.searchParams.get('versionId'), 'b2-version-456')
})

test('B2 errors do not expose response bodies or credentials', async () => {
  const storage = new B2SnapshotStorage({
    ...credentials,
    fetchImpl: async () => response('<Error><Code>AccessDenied</Code><Message>secret detail</Message></Error>', 403),
  })
  await assert.rejects(storage.head('uploads/a.zip'), (error) => {
    assert.equal(error.name, 'ObjectStorageError')
    assert.equal(error.code, 'AccessDenied')
    assert.doesNotMatch(error.message, /secret detail|synthetic-application-key/)
    return true
  })
})

test('B2 adapter rejects non-HTTPS endpoints before making a request', () => {
  assert.throws(
    () => new B2SnapshotStorage({ ...credentials, endpoint: 'http://s3.us-west-004.backblazeb2.com' }),
    /HTTPS/,
  )
})
