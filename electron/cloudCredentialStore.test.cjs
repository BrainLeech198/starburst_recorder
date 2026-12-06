const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { after, before, beforeEach, test } = require('node:test')
const { createCloudCredentialStore } = require('./cloudCredentialStore.cjs')

let testDirectory
let filePath

before(async () => {
  testDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'starburst-cloud-credential-'))
  filePath = path.join(testDirectory, 'cloud-session.enc')
})

beforeEach(async () => {
  await fs.unlink(filePath).catch(() => {})
})

after(async () => {
  await fs.unlink(filePath).catch(() => {})
  await fs.rmdir(testDirectory)
})

function fakeSafeStorage({ available = true, backend = 'gnome_libsecret' } = {}) {
  return {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString: (value) => Buffer.from(`encrypted:${value}`),
    decryptString: (value) => {
      const decoded = value.toString('utf8')
      if (!decoded.startsWith('encrypted:')) throw new Error('bad ciphertext')
      return decoded.slice('encrypted:'.length)
    },
  }
}

test('stores encrypted text, replaces it atomically, reads it back and clears it', async () => {
  const store = createCloudCredentialStore({
    safeStorage: fakeSafeStorage(),
    filePath,
    platform: 'linux',
  })

  assert.equal(await store.getAccessToken(), null)
  await store.setAccessToken('synthetic-session-token-1234567890')
  const first = await fs.readFile(filePath, 'utf8')
  assert.ok(!first.includes('synthetic-session-token-1234567890'))
  assert.equal(await store.getAccessToken(), 'synthetic-session-token-1234567890')

  await store.setAccessToken('replacement-session-token-1234567890')
  assert.equal(await store.getAccessToken(), 'replacement-session-token-1234567890')
  await store.clearAccessToken()
  assert.equal(await store.getAccessToken(), null)
})

test('rejects Linux basic_text and unavailable system encryption', async () => {
  const basicTextStore = createCloudCredentialStore({
    safeStorage: fakeSafeStorage({ backend: 'basic_text' }),
    filePath,
    platform: 'linux',
  })
  await assert.rejects(basicTextStore.setAccessToken('synthetic-session-token-1234567890'), {
    code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE',
  })

  const unavailableStore = createCloudCredentialStore({
    safeStorage: fakeSafeStorage({ available: false }),
    filePath,
    platform: 'win32',
  })
  await assert.rejects(unavailableStore.setAccessToken('synthetic-session-token-1234567890'), {
    code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE',
  })
  await assert.rejects(unavailableStore.getAccessToken(), {
    code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE',
  })
})

test('fails closed when the encrypted file is malformed', async () => {
  await fs.writeFile(filePath, 'not-an-encrypted-token', 'utf8')
  const store = createCloudCredentialStore({ safeStorage: fakeSafeStorage(), filePath, platform: 'win32' })
  await assert.rejects(store.getAccessToken(), { code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE' })
})

test('rejects invalid tokens without creating a file', async () => {
  const store = createCloudCredentialStore({ safeStorage: fakeSafeStorage(), filePath, platform: 'win32' })
  await assert.rejects(store.setAccessToken('  \r\n  '), { code: 'CLOUD_CREDENTIAL_INVALID' })
  await assert.rejects(fs.stat(filePath), { code: 'ENOENT' })
})
