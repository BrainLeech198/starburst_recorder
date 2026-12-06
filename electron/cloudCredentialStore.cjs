const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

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

/** Stores only safeStorage ciphertext under userData; this module never writes bearer tokens in plaintext. */
function createCloudCredentialStore({ safeStorage, filePath, platform = process.platform }) {
  if (!safeStorage || typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
    throw new TypeError('A safeStorage adapter and absolute credential path are required.')
  }

  async function getAccessToken() {
    assertSecureBackend(safeStorage, platform)
    let stat
    try {
      stat = await fs.lstat(filePath)
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw storageUnavailable()
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > MAX_CIPHERTEXT_FILE_BYTES) {
      throw storageUnavailable()
    }

    try {
      const encoded = await fs.readFile(filePath, 'utf8')
      const token = safeStorage.decryptString(decodeCiphertext(encoded))
      return validateToken(token)
    } catch {
      throw storageUnavailable()
    }
  }

  async function setAccessToken(token) {
    assertSecureBackend(safeStorage, platform)
    const value = validateToken(token)
    let encoded
    try {
      const ciphertext = safeStorage.encryptString(value)
      encoded = Buffer.from(ciphertext).toString('base64')
      if (!encoded || encoded.length > MAX_CIPHERTEXT_FILE_BYTES) throw storageUnavailable()
    } catch (error) {
      if (error?.code === 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE') throw error
      throw storageUnavailable()
    }

    const directory = path.dirname(filePath)
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`
    let handle
    try {
      await fs.mkdir(directory, { recursive: true, mode: 0o700 })
      handle = await fs.open(temporaryPath, 'wx', 0o600)
      await handle.writeFile(encoded, 'utf8')
      await handle.sync()
      await handle.close()
      handle = null
      await fs.rename(temporaryPath, filePath)
    } catch {
      if (handle) await handle.close().catch(() => {})
      await fs.unlink(temporaryPath).catch(() => {})
      throw storageUnavailable()
    }
  }

  async function clearAccessToken() {
    try {
      await fs.unlink(filePath)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw storageUnavailable()
    }
  }

  return { getAccessToken, setAccessToken, clearAccessToken }
}

module.exports = { createCloudCredentialStore }
