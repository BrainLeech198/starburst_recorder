export class ObjectStorageError extends Error {
  constructor(operation, status, code = 'ObjectStorageError') {
    super(`Object storage ${operation} failed (${status}, ${code})`)
    this.name = 'ObjectStorageError'
    this.operation = operation
    this.status = status
    this.code = code
  }
}

function encodeKey(key) {
  return key.split('/').map(encodeURIComponent).join('/')
}

function xmlField(xml, name) {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`).exec(xml)
  if (!match) return null
  return match[1]
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

async function responseError(response, operation) {
  const reader = response.body?.getReader()
  if (!reader) return new ObjectStorageError(operation, response.status, response.statusText ?? 'HTTPError')
  const chunks = []
  let size = 0
  let truncated = false
  try {
    while (size < 8192) {
      const { done, value } = await reader.read()
      if (done) break
      const remaining = 8192 - size
      const part = value.subarray(0, remaining)
      chunks.push(part)
      size += part.byteLength
      if (part.byteLength < value.byteLength) {
        truncated = true
        break
      }
    }
  } finally {
    if (truncated || size >= 8192) {
      try {
        await reader.cancel()
      } catch {
        // Error-body truncation must not hide the provider's HTTP status.
      }
    }
    reader.releaseLock()
  }
  const body = new TextDecoder().decode(concatenate(chunks, size))
  const code = body ? xmlField(body, 'Code') : null
  return new ObjectStorageError(operation, response.status, code ?? response.statusText ?? 'HTTPError')
}

function concatenate(chunks, totalBytes) {
  const bytes = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

class B2MultipartUpload {
  constructor(storage, key, uploadId) {
    this.storage = storage
    this.key = key
    this.uploadId = uploadId
  }

  async uploadPart(partNumber, body) {
    const url = this.storage.objectUrl(this.key)
    url.searchParams.set('partNumber', String(partNumber))
    url.searchParams.set('uploadId', this.uploadId)
    const response = await this.storage.request('upload_part', url, {
      method: 'PUT',
      body,
    })
    if (!response.ok) throw await responseError(response, 'upload_part')
    const etag = response.headers.get('etag')
    if (!etag) throw new ObjectStorageError('upload_part', response.status, 'MissingETag')
    return { etag }
  }

  async complete(parts) {
    const body = `<CompleteMultipartUpload>${parts
      .map(({ partNumber, etag }) => `<Part><PartNumber>${partNumber}</PartNumber><ETag>${escapeXml(etag)}</ETag></Part>`)
      .join('')}</CompleteMultipartUpload>`
    const url = this.storage.objectUrl(this.key)
    url.searchParams.set('uploadId', this.uploadId)
    const response = await this.storage.request('complete_upload', url, {
      method: 'POST',
      headers: { 'content-type': 'application/xml' },
      body,
    })
    if (!response.ok) throw await responseError(response, 'complete_upload')
    const result = await response.text()
    if (xmlField(result, 'Error')) {
      throw new ObjectStorageError('complete_upload', response.status, xmlField(result, 'Code') ?? 'EmbeddedError')
    }
    return response.headers.get('x-amz-version-id') ?? xmlField(result, 'VersionId')
  }

  async abort() {
    const url = this.storage.objectUrl(this.key)
    url.searchParams.set('uploadId', this.uploadId)
    const response = await this.storage.request('abort_upload', url, { method: 'DELETE' })
    if (response.ok || response.status === 404) return
    throw await responseError(response, 'abort_upload')
  }
}

export class B2SnapshotStorage {
  constructor({ endpoint, bucket, region, keyId, applicationKey, fetchImpl = fetch }) {
    if (!endpoint || !bucket || !region || !keyId || !applicationKey) {
      throw new TypeError('B2 S3 endpoint, bucket, region, and credentials are required')
    }

    const parsedEndpoint = new URL(endpoint)
    if (parsedEndpoint.protocol !== 'https:' || parsedEndpoint.username || parsedEndpoint.password || parsedEndpoint.search || parsedEndpoint.hash) {
      throw new TypeError('B2 endpoint must be a plain HTTPS endpoint')
    }

    this.endpoint = parsedEndpoint.toString().replace(/\/$/, '')
    this.bucket = bucket
    this.fetchImpl = fetchImpl
    this.requiresVersionId = true
    this.clientOptions = {
      accessKeyId: keyId,
      secretAccessKey: applicationKey,
      service: 's3',
      region,
      retries: 0,
    }
    this.clientPromise = null
  }

  objectUrl(key) {
    return new URL(`${this.endpoint}/${encodeURIComponent(this.bucket)}/${encodeKey(key)}`)
  }

  async request(_operation, url, init) {
    if (!this.clientPromise) {
      this.clientPromise = import('aws4fetch').then(({ AwsClient }) => new AwsClient(this.clientOptions))
    }
    const client = await this.clientPromise
    const signedRequest = await client.sign(url, init)
    return this.fetchImpl(signedRequest)
  }

  async createMultipartUpload(key, options) {
    const url = this.objectUrl(key)
    url.search = 'uploads'
    const response = await this.request('create_upload', url, {
      method: 'POST',
      headers: {
        'content-type': options.httpMetadata?.contentType ?? 'application/octet-stream',
        'x-amz-meta-manifestsha256': options.customMetadata?.manifestSha256 ?? '',
        'x-amz-meta-expectedbytes': options.customMetadata?.expectedBytes ?? '',
        'x-amz-meta-uploadid': options.customMetadata?.uploadId ?? '',
      },
    })
    if (!response.ok) throw await responseError(response, 'create_upload')
    const uploadId = xmlField(await response.text(), 'UploadId')
    if (!uploadId) throw new ObjectStorageError('create_upload', response.status, 'MissingUploadId')
    return new B2MultipartUpload(this, key, uploadId)
  }

  resumeMultipartUpload(key, uploadId) {
    if (!uploadId) throw new TypeError('Multipart upload ID is required')
    return new B2MultipartUpload(this, key, uploadId)
  }

  async head(key, versionId = null) {
    const url = this.objectUrl(key)
    if (versionId !== null) url.searchParams.set('versionId', versionId)
    const response = await this.request('head_object', url, { method: 'HEAD' })
    if (response.status === 404) return null
    if (!response.ok) throw await responseError(response, 'head_object')
    const size = Number(response.headers.get('content-length'))
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new ObjectStorageError('head_object', response.status, 'InvalidContentLength')
    }
    return {
      size,
      httpEtag: response.headers.get('etag'),
      versionId: response.headers.get('x-amz-version-id'),
      customMetadata: {
        manifestSha256: response.headers.get('x-amz-meta-manifestsha256'),
        expectedBytes: response.headers.get('x-amz-meta-expectedbytes'),
        uploadId: response.headers.get('x-amz-meta-uploadid'),
      },
    }
  }

  async delete(key, versionId) {
    if (typeof versionId !== 'string' || versionId.length === 0) {
      throw new ObjectStorageError('delete_object', 400, 'MissingVersionId')
    }
    const url = this.objectUrl(key)
    url.searchParams.set('versionId', versionId)
    const response = await this.request('delete_object', url, { method: 'DELETE' })
    if (response.ok || response.status === 404) return
    throw await responseError(response, 'delete_object')
  }

  async get(key, versionId = null) {
    const url = this.objectUrl(key)
    if (versionId !== null) url.searchParams.set('versionId', versionId)
    const response = await this.request('get_object', url, { method: 'GET' })
    if (response.status === 404) return null
    if (!response.ok) throw await responseError(response, 'get_object')
    const contentLength = response.headers.get('content-length')
    const size = contentLength === null ? Number.NaN : Number(contentLength)
    if (!Number.isSafeInteger(size) || size < 0) {
      await response.body?.cancel()
      throw new ObjectStorageError('get_object', response.status, 'InvalidContentLength')
    }
    return {
      body: response.body,
      size,
      httpEtag: response.headers.get('etag'),
      versionId: response.headers.get('x-amz-version-id'),
      customMetadata: {
        manifestSha256: response.headers.get('x-amz-meta-manifestsha256'),
        expectedBytes: response.headers.get('x-amz-meta-expectedbytes'),
        uploadId: response.headers.get('x-amz-meta-uploadid'),
      },
    }
  }
}

export function getSnapshotStorage(env) {
  const provider = env.OBJECT_STORAGE_PROVIDER ?? 'r2'
  if (provider === 'filesystem' && env.LOCAL_OBJECTS) return env.LOCAL_OBJECTS
  if (provider === 'r2' && env.SNAPSHOTS) return env.SNAPSHOTS
  if (provider === 'b2') {
    return new B2SnapshotStorage({
      endpoint: env.B2_ENDPOINT,
      bucket: env.B2_BUCKET,
      region: env.B2_REGION,
      keyId: env.B2_KEY_ID,
      applicationKey: env.B2_APPLICATION_KEY,
    })
  }
  throw new Error('Object storage provider is not configured')
}
