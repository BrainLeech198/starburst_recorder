const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

const MAX_TOKEN_LENGTH = 8192
const MAX_CIPHERTEXT_FILE_BYTES = 32768
const LINUX_SECURE_BACKENDS = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'])

function storageUnavailable() {
  const error = new Error('Secure cloud credential storage is unavailable.')
  error.code = 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE'
  return error
}

function validateToken(token) {
  if (typeof token !== 'string') throw storageUnavailable()
  const value = token.trim()
  if (!value || value.length > MAX_TOKEN_LENGTH || /[\r\n]/.test(value)) {
    const error = new Error('Cloud access token is invalid.')
    error.code = 'CLOUD_CREDENTIAL_INVALID'
    throw error
  }
  return value
}

function normalizeServiceOrigin(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    throw storageUnavailable()
  }
  try {
    const url = new URL(value)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (
      url.origin !== value ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      throw storageUnavailable()
    }
    return url.origin
  } catch {
    throw storageUnavailable()
  }
}

function serviceKey(origin) {
  return createHash('sha256').update(origin).digest('hex')
}

function assertSecureBackend(safeStorage, platform) {
  try {
    if (!safeStorage.isEncryptionAvailable()) throw storageUnavailable()
    if (platform === 'linux' && !LINUX_SECURE_BACKENDS.has(safeStorage.getSelectedStorageBackend())) {
      throw storageUnavailable()
    }
  } catch (error) {
    if (error?.code === 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE') throw error
    throw storageUnavailable()
  }
}

function decodeCiphertext(encoded) {
  if (
    typeof encoded !== 'string' ||
    encoded.length === 0 ||
    encoded.length > MAX_CIPHERTEXT_FILE_BYTES ||
    encoded.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  ) {
    throw storageUnavailable()
  }
  const ciphertext = Buffer.from(encoded, 'base64')
  if (ciphertext.byteLength === 0 || ciphertext.toString('base64') !== encoded) {
    throw storageUnavailable()
  }
  return ciphertext
}

/** Stores one safeStorage-encrypted token per origin; the original file remains the legacy service slot. */
function createCloudCredentialStore({ safeStorage, filePath, platform = process.platform }) {
  if (!safeStorage || typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
    throw new TypeError('A safeStorage adapter and absolute credential path are required.')
  }

  function filePathForOrigin(origin, legacyOrigin) {
    return legacyOrigin === origin ? filePath : filePath + '.' + serviceKey(origin) + '.enc'
  }

  async function readToken(tokenPath) {
    assertSecureBackend(safeStorage, platform)
    let stat
    try {
      stat = await fs.lstat(tokenPath)
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw storageUnavailable()
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > MAX_CIPHERTEXT_FILE_BYTES) {
      throw storageUnavailable()
    }

    try {
      const encoded = await fs.readFile(tokenPath, 'utf8')
      return validateToken(safeStorage.decryptString(decodeCiphertext(encoded)))
    } catch {
      throw storageUnavailable()
    }
  }

  async function writeToken(tokenPath, token) {
    assertSecureBackend(safeStorage, platform)
    let encoded
    try {
      const ciphertext = safeStorage.encryptString(validateToken(token))
      encoded = Buffer.from(ciphertext).toString('base64')
      if (!encoded || encoded.length > MAX_CIPHERTEXT_FILE_BYTES) throw storageUnavailable()
    } catch (error) {
      if (error?.code === 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE' || error?.code === 'CLOUD_CREDENTIAL_INVALID') {
        throw error
      }
      throw storageUnavailable()
    }

    const directory = path.dirname(tokenPath)
    const temporaryPath = tokenPath + '.' + randomUUID() + '.tmp'
    let handle
    try {
      await fs.mkdir(directory, { recursive: true, mode: 0o700 })
      handle = await fs.open(temporaryPath, 'wx', 0o600)
      await handle.writeFile(encoded, 'utf8')
      await handle.sync()
      await handle.close()
      handle = null
      await fs.rename(temporaryPath, tokenPath)
    } catch {
      if (handle) await handle.close().catch(() => {})
      await fs.unlink(temporaryPath).catch(() => {})
      throw storageUnavailable()
    }
  }

  async function getAccessToken(serviceOrigin, legacyOrigin) {
    const origin = normalizeServiceOrigin(serviceOrigin)
    const legacy = legacyOrigin ? normalizeServiceOrigin(legacyOrigin) : undefined
    return readToken(filePathForOrigin(origin, legacy))
  }

  async function setAccessToken(serviceOrigin, token, legacyOrigin) {
    const origin = normalizeServiceOrigin(serviceOrigin)
    const legacy = legacyOrigin ? normalizeServiceOrigin(legacyOrigin) : undefined
    await writeToken(filePathForOrigin(origin, legacy), token)
  }

  async function clearAccessToken(serviceOrigin, legacyOrigin) {
    const origin = normalizeServiceOrigin(serviceOrigin)
    const legacy = legacyOrigin ? normalizeServiceOrigin(legacyOrigin) : undefined
    const tokenPath = filePathForOrigin(origin, legacy)
    try {
      await fs.unlink(tokenPath)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw storageUnavailable()
    }
  }

  return { getAccessToken, setAccessToken, clearAccessToken }
}

module.exports = { createCloudCredentialStore }
