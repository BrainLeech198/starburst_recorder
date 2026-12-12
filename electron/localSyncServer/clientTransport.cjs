const nodeCrypto = require('node:crypto')
const fs = require('node:fs/promises')
const https = require('node:https')
const net = require('node:net')
const path = require('node:path')

const MAX_CERTIFICATE_BYTES = 24 * 1024
const MAX_ACTIVE_REQUESTS = 12
const MAX_REQUEST_BODY_BYTES = 8 * 1024 * 1024
const MAX_BRIDGE_CHUNK_BYTES = 192 * 1024
const REQUEST_IDLE_TIMEOUT_MS = 2 * 60 * 1000
const REQUEST_HEADERS = new Set(['accept', 'authorization', 'content-type', 'x-chunk-sha256'])
const RESPONSE_HEADERS = new Set([
  'cache-control', 'content-length', 'content-type', 'etag', 'retry-after',
  'x-manifest-sha256', 'x-snapshot-id',
])

function privateIpv4(address) {
  if (!net.isIPv4(address)) return false
  const [first, second] = address.split('.').map(Number)
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168)
}

function normalizeLocalOrigin(value) {
  if (typeof value !== 'string' || value.length > 128) throw new Error('LOCAL_SYNC_ORIGIN_INVALID')
  let url
  try { url = new URL(value) } catch { throw new Error('LOCAL_SYNC_ORIGIN_INVALID') }
  if (
    url.protocol !== 'https:' || !privateIpv4(url.hostname) || !url.port ||
    url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    (value !== url.origin && value !== `${url.origin}/`)
  ) throw new Error('LOCAL_SYNC_ORIGIN_INVALID')
  const port = Number(url.port)
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('LOCAL_SYNC_ORIGIN_INVALID')
  return url.origin
}

function parseRootCertificate(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > MAX_CERTIFICATE_BYTES) {
    throw new Error('LOCAL_SYNC_CERTIFICATE_INVALID')
  }
  let certificate
  try { certificate = new nodeCrypto.X509Certificate(bytes) } catch { throw new Error('LOCAL_SYNC_CERTIFICATE_INVALID') }
  if (!certificate.ca) throw new Error('LOCAL_SYNC_CERTIFICATE_NOT_CA')
  const now = Date.now()
  if (now < Date.parse(certificate.validFrom) || now > Date.parse(certificate.validTo)) {
    throw new Error('LOCAL_SYNC_CERTIFICATE_EXPIRED')
  }
  return {
    fingerprint: certificate.fingerprint256.toUpperCase(),
    pem: certificate.toString(),
  }
}

function parseHeaders(value, allowlist) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('LOCAL_SYNC_HEADERS_INVALID')
  const result = {}
  for (const [name, headerValue] of Object.entries(value)) {
    const normalizedName = name.toLowerCase()
    if (!allowlist.has(normalizedName) || typeof headerValue !== 'string' || /[\r\n]/.test(headerValue)) {
      throw new Error('LOCAL_SYNC_HEADERS_INVALID')
    }
    result[normalizedName] = headerValue
  }
  return result
}

function createLocalSyncClientTransport({ userDataPath, safeStorage, dialog, getWindow, platform = process.platform }) {
  if (typeof userDataPath !== 'string' || !path.isAbsolute(userDataPath)) throw new TypeError('Absolute user data path required')
  if (!safeStorage || typeof safeStorage.encryptString !== 'function') throw new TypeError('Electron safeStorage required')

  const trustDirectory = path.join(userDataPath, 'local-sync-trust')
  const requests = new Map()
  const openingRequests = new Set()

  function assertEncryptionAvailable() {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('LOCAL_SYNC_SECURE_STORAGE_UNAVAILABLE')
    if (platform !== 'win32') throw new Error('LOCAL_SYNC_DESKTOP_TRANSPORT_UNSUPPORTED')
  }

  function trustPath(origin) {
    return path.join(trustDirectory, `${nodeCrypto.createHash('sha256').update(origin).digest('hex')}.enc`)
  }

  async function readTrust(origin) {
    assertEncryptionAvailable()
    const filePath = trustPath(origin)
    let stat
    try { stat = await fs.lstat(filePath) } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw new Error('LOCAL_SYNC_TRUST_READ_FAILED', { cause: error })
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > 64 * 1024) {
      throw new Error('LOCAL_SYNC_TRUST_INVALID')
    }
    try {
      const encoded = await fs.readFile(filePath, 'utf8')
      const encrypted = Buffer.from(encoded, 'base64')
      if (!encoded || encrypted.toString('base64') !== encoded) throw new Error('invalid_ciphertext')
      const value = JSON.parse(safeStorage.decryptString(encrypted))
      if (value.origin !== origin || typeof value.certificateBase64 !== 'string') throw new Error('invalid_origin')
      const parsed = parseRootCertificate(Buffer.from(value.certificateBase64, 'base64'))
      if (parsed.fingerprint !== value.fingerprint) throw new Error('invalid_fingerprint')
      return { ...parsed, origin, certificateBase64: value.certificateBase64 }
    } catch {
      throw new Error('LOCAL_SYNC_TRUST_INVALID')
    }
  }

  async function selectRootCertificate(origin, title) {
    const normalizedOrigin = normalizeLocalOrigin(origin)
    assertEncryptionAvailable()
    const result = await dialog.showOpenDialog(getWindow(), {
      title,
      properties: ['openFile'],
      filters: [{ name: title, extensions: ['cer', 'crt', 'pem'] }],
    })
    if (result.canceled || result.filePaths.length !== 1) return { canceled: true }
    const stat = await fs.stat(result.filePaths[0])
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_CERTIFICATE_BYTES) {
      throw new Error('LOCAL_SYNC_CERTIFICATE_INVALID')
    }
    const bytes = await fs.readFile(result.filePaths[0])
    const parsed = parseRootCertificate(bytes)
    return {
      canceled: false,
      origin: normalizedOrigin,
      certificateBase64: bytes.toString('base64'),
      fingerprint: parsed.fingerprint,
    }
  }

  async function trustRootCertificate(options) {
    const origin = normalizeLocalOrigin(options?.origin)
    assertEncryptionAvailable()
    if (
      options?.fingerprintConfirmed !== true || typeof options?.certificateBase64 !== 'string' ||
      options.certificateBase64.length > 4 * Math.ceil(MAX_CERTIFICATE_BYTES / 3)
    ) {
      throw new Error('LOCAL_SYNC_FINGERPRINT_CONFIRMATION_REQUIRED')
    }
    const bytes = Buffer.from(options.certificateBase64, 'base64')
    if (bytes.toString('base64') !== options.certificateBase64) throw new Error('LOCAL_SYNC_CERTIFICATE_INVALID')
    const parsed = parseRootCertificate(bytes)
    const expected = typeof options.expectedFingerprint === 'string'
      ? options.expectedFingerprint.trim().replace(/\s/g, '').toUpperCase()
      : ''
    const actual = parsed.fingerprint.replace(/:/g, '')
    if (expected !== actual) throw new Error('LOCAL_SYNC_FINGERPRINT_MISMATCH')

    const value = JSON.stringify({ origin, certificateBase64: bytes.toString('base64'), fingerprint: parsed.fingerprint })
    const encrypted = safeStorage.encryptString(value).toString('base64')
    const filePath = trustPath(origin)
    const temporaryPath = `${filePath}.${nodeCrypto.randomUUID()}.tmp`
    await fs.mkdir(trustDirectory, { recursive: true })
    try {
      await fs.writeFile(temporaryPath, encrypted, { encoding: 'utf8', flag: 'wx' })
      await fs.rename(temporaryPath, filePath)
    } catch (error) {
      await fs.unlink(temporaryPath).catch(() => {})
      throw new Error('LOCAL_SYNC_TRUST_SAVE_FAILED', { cause: error })
    }
    return { fingerprint: parsed.fingerprint }
  }

  async function getTrustedRoot(origin) {
    const normalizedOrigin = normalizeLocalOrigin(origin)
    const trust = await readTrust(normalizedOrigin)
    return trust ? { trusted: true, fingerprint: trust.fingerprint } : { trusted: false }
  }

  async function clearTrustedRoot(origin) {
    const normalizedOrigin = normalizeLocalOrigin(origin)
    assertEncryptionAvailable()
    try { await fs.unlink(trustPath(normalizedOrigin)) } catch (error) {
      if (error?.code !== 'ENOENT') throw new Error('LOCAL_SYNC_TRUST_CLEAR_FAILED', { cause: error })
    }
  }

  function validateRequest(options) {
    const origin = normalizeLocalOrigin(options?.origin)
    if (
      typeof options.requestId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(options.requestId)
    ) throw new Error('LOCAL_SYNC_REQUEST_ID_INVALID')
    let url
    try { url = new URL(options.url) } catch { throw new Error('LOCAL_SYNC_URL_INVALID') }
    if (
      url.origin !== origin || url.protocol !== 'https:' || url.username || url.password || url.hash ||
      !url.pathname.startsWith('/v1/')
    ) throw new Error('LOCAL_SYNC_URL_NOT_ALLOWED')
    const method = String(options.method || '').toUpperCase()
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) throw new Error('LOCAL_SYNC_METHOD_NOT_ALLOWED')
    const bodyLength = options.bodyLength
    if (!Number.isSafeInteger(bodyLength) || bodyLength < 0 || bodyLength > MAX_REQUEST_BODY_BYTES) {
      throw new Error('LOCAL_SYNC_REQUEST_BODY_INVALID')
    }
    return { origin, url, method, bodyLength, headers: parseHeaders(options.headers, REQUEST_HEADERS) }
  }

  async function openRequest(options) {
    const checked = validateRequest(options)
    if (
      requests.size + openingRequests.size >= MAX_ACTIVE_REQUESTS ||
      requests.has(options.requestId) || openingRequests.has(options.requestId)
    ) throw new Error('LOCAL_SYNC_REQUEST_LIMIT')
    openingRequests.add(options.requestId)

    try {
      const trust = await readTrust(checked.origin)
      if (!trust) throw new Error('LOCAL_SERVER_CERTIFICATE_NOT_TRUSTED')

      let resolveHeaders
      let rejectHeaders
      const headersPromise = new Promise((resolve, reject) => { resolveHeaders = resolve; rejectHeaders = reject })
      headersPromise.catch(() => {})
      const request = https.request(checked.url, {
        method: checked.method,
        headers: checked.headers,
        ca: trust.pem,
        rejectUnauthorized: true,
        agent: false,
        maxHeaderSize: 16 * 1024,
        timeout: 60_000,
      }, (response) => {
        const headers = {}
        for (const [name, value] of Object.entries(response.headers)) {
          if (RESPONSE_HEADERS.has(name.toLowerCase()) && typeof value === 'string') headers[name.toLowerCase()] = value
        }
        resolveHeaders({ status: response.statusCode, headers, response })
      })
      const state = {
        id: options.requestId,
        request,
        bodyLength: checked.bodyLength,
        written: 0,
        headersPromise,
        response: null,
        responseIterator: null,
        pendingResponse: Buffer.alloc(0),
        expiresAt: Date.now() + REQUEST_IDLE_TIMEOUT_MS,
      }
      request.once('error', (error) => rejectHeaders(error))
      request.once('timeout', () => request.destroy(new Error('LOCAL_SYNC_REQUEST_TIMEOUT')))
      requests.set(state.id, state)
    } finally {
      openingRequests.delete(options.requestId)
    }
  }

  function getRequest(requestId) {
    const state = requests.get(requestId)
    if (!state) throw new Error('LOCAL_SYNC_REQUEST_NOT_FOUND')
    if (Date.now() > state.expiresAt) {
      requests.delete(requestId)
      state.request.destroy()
      throw new Error('LOCAL_SYNC_REQUEST_EXPIRED')
    }
    state.expiresAt = Date.now() + REQUEST_IDLE_TIMEOUT_MS
    return state
  }

  async function writeRequestChunk({ requestId, chunkBase64 }) {
    const state = getRequest(requestId)
    if (typeof chunkBase64 !== 'string' || chunkBase64.length > 4 * Math.ceil(MAX_BRIDGE_CHUNK_BYTES / 3)) {
      throw new Error('LOCAL_SYNC_REQUEST_CHUNK_INVALID')
    }
    const bytes = Buffer.from(chunkBase64, 'base64')
    if (!bytes.length || bytes.length > MAX_BRIDGE_CHUNK_BYTES || bytes.toString('base64') !== chunkBase64 ||
      bytes.length > state.bodyLength - state.written) throw new Error('LOCAL_SYNC_REQUEST_CHUNK_INVALID')
    state.written += bytes.length
    if (!state.request.write(bytes)) await new Promise((resolve, reject) => {
      state.request.once('drain', resolve)
      state.request.once('error', reject)
    })
  }

  async function finishRequest({ requestId }) {
    const state = getRequest(requestId)
    if (state.written !== state.bodyLength) throw new Error('LOCAL_SYNC_REQUEST_BODY_LENGTH_MISMATCH')
    state.request.end()
    const result = await state.headersPromise
    if (!Number.isInteger(result.status) || result.status < 200 || result.status > 599) {
      requests.delete(requestId)
      result.response.destroy()
      throw new Error('LOCAL_SYNC_RESPONSE_STATUS_INVALID')
    }
    state.response = result.response
    if (result.response.statusCode === 204 || result.response.statusCode === 205 || result.response.statusCode === 304) {
      requests.delete(requestId)
      result.response.destroy()
      return { status: result.status, headers: result.headers, hasBody: false }
    }
    state.responseIterator = result.response[Symbol.asyncIterator]()
    return { status: result.status, headers: result.headers, hasBody: true }
  }

  async function readResponseChunk({ requestId, maxBytes }) {
    const state = getRequest(requestId)
    if (!state.responseIterator || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_BRIDGE_CHUNK_BYTES) {
      throw new Error('LOCAL_SYNC_RESPONSE_CHUNK_INVALID')
    }
    while (state.pendingResponse.length < maxBytes) {
      const result = await state.responseIterator.next()
      if (result.done) {
        requests.delete(requestId)
        return { done: true, chunkBase64: '' }
      }
      state.pendingResponse = state.pendingResponse.length
        ? Buffer.concat([state.pendingResponse, result.value])
        : Buffer.from(result.value)
    }
    const bytes = state.pendingResponse.subarray(0, maxBytes)
    state.pendingResponse = state.pendingResponse.subarray(bytes.length)
    return { done: false, chunkBase64: bytes.toString('base64') }
  }

  async function cancelRequest({ requestId }) {
    const state = requests.get(requestId)
    if (!state) return
    requests.delete(requestId)
    state.response?.destroy()
    state.request.destroy()
  }

  return {
    selectRootCertificate,
    trustRootCertificate,
    getTrustedRoot,
    clearTrustedRoot,
    openRequest,
    writeRequestChunk,
    finishRequest,
    readResponseChunk,
    cancelRequest,
  }
}

module.exports = { createLocalSyncClientTransport, normalizeLocalOrigin, parseRootCertificate }
