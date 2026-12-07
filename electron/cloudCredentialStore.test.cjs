const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { after, before, beforeEach, test } = require('node:test')
const { createCloudCredentialStore } = require('./cloudCredentialStore.cjs')

let testDirectory
let filePath
const cloudOrigin = 'https://cloud.example'
const localOrigin = 'https://192.168.1.20:48375'

before(async () => {
  testDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'starburst-cloud-credential-'))
  filePath = path.join(testDirectory, 'cloud-session.enc')
})

beforeEach(async () => {
  for (const name of await fs.readdir(testDirectory)) {
    await fs.rm(path.join(testDirectory, name), { recursive: true, force: true })
  }
})

after(async () => {
  await fs.rm(testDirectory, { recursive: true, force: true })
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

  assert.equal(await store.getAccessToken(cloudOrigin, cloudOrigin), null)
  await store.setAccessToken(cloudOrigin, 'synthetic-session-token-1234567890', cloudOrigin)
  const first = await fs.readFile(filePath, 'utf8')
  assert.ok(!first.includes('synthetic-session-token-1234567890'))
  assert.equal(await store.getAccessToken(cloudOrigin, cloudOrigin), 'synthetic-session-token-1234567890')

  await store.setAccessToken(cloudOrigin, 'replacement-session-token-1234567890', cloudOrigin)
  assert.equal(await store.getAccessToken(cloudOrigin, cloudOrigin), 'replacement-session-token-1234567890')
  await store.clearAccessToken(cloudOrigin, cloudOrigin)
  assert.equal(await store.getAccessToken(cloudOrigin, cloudOrigin), null)
})

test('keeps tokens separate by service and scopes an unlabelled old token to its configured origin only', async () => {
  const safeStorage = fakeSafeStorage()
  const store = createCloudCredentialStore({ safeStorage, filePath, platform: 'win32' })
  await fs.writeFile(filePath, Buffer.from(safeStorage.encryptString('old-cloud-token-1234567890')).toString('base64'))

  assert.equal(await store.getAccessToken(localOrigin), null)
  assert.equal(await store.getAccessToken(cloudOrigin, cloudOrigin), 'old-cloud-token-1234567890')
  await store.setAccessToken(localOrigin, 'local-session-token-1234567890')
  await store.setAccessToken(cloudOrigin, 'new-cloud-session-token-1234567890', cloudOrigin)

  assert.equal(await store.getAccessToken(localOrigin), 'local-session-token-1234567890')
  assert.equal(await store.getAccessToken(cloudOrigin, cloudOrigin), 'new-cloud-session-token-1234567890')
  await store.clearAccessToken(cloudOrigin, cloudOrigin)
  assert.equal(await store.getAccessToken(cloudOrigin, cloudOrigin), null)
  assert.equal(await store.getAccessToken(localOrigin), 'local-session-token-1234567890')
})

test('rejects Linux basic_text and unavailable system encryption', async () => {
  const basicTextStore = createCloudCredentialStore({
    safeStorage: fakeSafeStorage({ backend: 'basic_text' }),
    filePath,
    platform: 'linux',
  })
  await assert.rejects(basicTextStore.setAccessToken(cloudOrigin, 'synthetic-session-token-1234567890'), {
    code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE',
  })

  const unavailableStore = createCloudCredentialStore({
    safeStorage: fakeSafeStorage({ available: false }),
    filePath,
    platform: 'win32',
  })
  await assert.rejects(unavailableStore.setAccessToken(cloudOrigin, 'synthetic-session-token-1234567890'), {
    code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE',
  })
  await assert.rejects(unavailableStore.getAccessToken(cloudOrigin), {
    code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE',
  })
})

test('fails closed when the encrypted file is malformed', async () => {
  await fs.writeFile(filePath, 'not-an-encrypted-token', 'utf8')
  const store = createCloudCredentialStore({ safeStorage: fakeSafeStorage(), filePath, platform: 'win32' })
  await assert.rejects(store.getAccessToken(cloudOrigin, cloudOrigin), {
    code: 'CLOUD_CREDENTIAL_STORAGE_UNAVAILABLE',
  })
})

test('rejects invalid tokens without creating a file', async () => {
  const store = createCloudCredentialStore({ safeStorage: fakeSafeStorage(), filePath, platform: 'win32' })
  await assert.rejects(store.setAccessToken(cloudOrigin, '  \r\n  '), { code: 'CLOUD_CREDENTIAL_INVALID' })
  await assert.rejects(fs.stat(filePath), { code: 'ENOENT' })
})
