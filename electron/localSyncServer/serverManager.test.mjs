import { createRequire } from 'node:module'
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const { LocalSyncServerManager, loadWorkerModule, readDataDirectory, resolveWorkerRuntimePaths } = require('./serverManager.cjs')
const { openLocalD1 } = require('./sqliteD1.cjs')
const { applyCloudSyncMigrations } = require('./migrations.cjs')
const { LocalPairingAuthority } = require('./pairingAuthority.cjs')
const installerConfig = require('../../package/windows/electron-builder.local-sync.cjs')
const packageBuild = require('../../package.json').build

let temporaryDirectory

afterEach(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
  temporaryDirectory = undefined
})

describe('local sync server manager', () => {
  it('keeps the app build settings and packages only the Worker runtime resources', () => {
    expect(installerConfig.files).toEqual(packageBuild.files)
    expect(installerConfig.extraResources.map(({ from, to }) => [from, to])).toEqual([
      ['worker/cloud-sync/src', 'worker/cloud-sync/src'],
      ['worker/cloud-sync/migrations', 'worker/cloud-sync/migrations'],
      ['worker/cloud-sync/package.json', 'worker/cloud-sync/package.json'],
    ])
  })

  it('loads Worker assets from the installer resources directory when packaged', () => {
    expect(resolveWorkerRuntimePaths({
      appPath: 'C:\\Program Files\\Starburst\\resources\\app.asar',
      resourcesPath: 'C:\\Program Files\\Starburst\\resources',
      isPackaged: true,
    })).toEqual({
      entry: path.join('C:\\Program Files\\Starburst\\resources', 'worker', 'cloud-sync', 'src', 'index.js'),
      migrations: path.join('C:\\Program Files\\Starburst\\resources', 'worker', 'cloud-sync', 'migrations'),
    })
  })

  it('loads Worker assets from the repository during development', () => {
    expect(resolveWorkerRuntimePaths({
      appPath: 'D:\\repo',
      resourcesPath: 'D:\\repo\\node_modules\\electron\\dist\\resources',
      isPackaged: false,
    })).toEqual({
      entry: path.join('D:\\repo', 'worker', 'cloud-sync', 'src', 'index.js'),
      migrations: path.join('D:\\repo', 'worker', 'cloud-sync', 'migrations'),
    })
  })

  it('starts opt-in on an independent SQLite database and closes it with the listeners', async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-server-manager-'))
    const appDataDirectory = path.join(temporaryDirectory, 'AppData')
    const userDataDirectory = path.join(appDataDirectory, 'starburst-recorder')
    const diaryDatabasePath = path.join(userDataDirectory, 'starburst.db')
    const configPath = path.join(userDataDirectory, 'local-sync-server.json')
    await mkdir(userDataDirectory, { recursive: true })
    await writeFile(diaryDatabasePath, 'diary-database-sentinel')
    const migrationDirectory = fileURLToPath(new URL('../../worker/cloud-sync/migrations/', import.meta.url))
    let listenerArguments
    const stopListeners = vi.fn()
    const dependencies = {
      listAddresses: () => ['192.168.6.25'],
      loadTls: async ({ addresses }) => ({
        addresses,
        key: Buffer.from('private-key-stub'),
        cert: Buffer.from('certificate-stub'),
        fingerprint: 'root-fingerprint',
        serverFingerprint: 'server-fingerprint',
        rootCertificatePath: path.join(temporaryDirectory, 'authority.cer'),
      }),
      loadWorker: async () => ({ fetch: vi.fn() }),
      startListeners: async (value) => {
        listenerArguments = value
        return {
          port: 48375,
          addresses: ['192.168.6.25'],
          urls: ['https://192.168.6.25:48375'],
          stop: stopListeners,
        }
      },
    }
    const manager = new LocalSyncServerManager({
      appDataDirectory,
      configPath,
      diaryDatabasePath,
      workerEntryPath: path.join(temporaryDirectory, 'worker-entry.js'),
      migrationsDirectory: migrationDirectory,
      safeStorage: {},
      dependencies,
    })

    const stoppedStatus = await manager.getStatus()
    expect(stoppedStatus.running).toBe(false)
    expect(stoppedStatus.dataDirectory).toBe(path.join(appDataDirectory, 'starburst-recorder-server'))

    const startedStatus = await manager.start()
    const serverDatabasePath = startedStatus.databasePath
    expect(startedStatus.running).toBe(true)
    expect(startedStatus.databasePath).not.toBe(diaryDatabasePath)
    expect(startedStatus.migrationCount).toBe(12)
    expect(startedStatus.urls).toEqual(['https://192.168.6.25:48375'])
    expect(await readFile(diaryDatabasePath, 'utf8')).toBe('diary-database-sentinel')
    expect(listenerArguments.env.CLOUD_SYNC_MODE).toBe('local')
    expect(listenerArguments.env.OBJECT_STORAGE_PROVIDER).toBe('filesystem')
    expect(listenerArguments.env.LOCAL_DEV_TOKEN).toBeUndefined()
    expect(listenerArguments.env.LOCAL_PAIRING).toBeDefined()
    expect(listenerArguments.env.DB.filePath).toBe(serverDatabasePath)
    expect(listenerArguments.env.LOCAL_OBJECTS.rootPath).toBe(startedStatus.dataDirectory)
    expect(startedStatus.storage.objectCount).toBe(0)
    expect(manager.createPairingCode().code).toMatch(/^\d{8}$/)

    const stoppedAgain = await manager.stop()
    expect(stoppedAgain.running).toBe(false)
    expect(() => manager.createPairingCode()).toThrow('LOCAL_SERVER_NOT_RUNNING')
    expect(stopListeners).toHaveBeenCalledTimes(1)
    const closedDatabase = openLocalD1(serverDatabasePath)
    try {
      expect(await closedDatabase.prepare('SELECT COUNT(*) AS count FROM local_server_migrations').first())
        .toMatchObject({ count: 12 })
    } finally {
      closedDatabase.close()
    }
  })

  it('pairs devices into one isolated local account and stores only session token hashes', async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-local-pairing-'))
    const database = openLocalD1(path.join(temporaryDirectory, 'server.sqlite'))
    const migrationsDirectory = fileURLToPath(new URL('../../worker/cloud-sync/migrations/', import.meta.url))
    const workerEntryPath = fileURLToPath(new URL('../../worker/cloud-sync/src/index.js', import.meta.url))
    const worker = await loadWorkerModule(workerEntryPath)
    const pairing = new LocalPairingAuthority()
    applyCloudSyncMigrations(database, migrationsDirectory)
    const env = {
      DB: database,
      LOCAL_PAIRING: pairing,
      OBJECT_STORAGE_PROVIDER: 'filesystem',
      CLOUD_SYNC_MODE: 'local',
      APP_ALLOWED_ORIGINS: 'https://starburst-recorder.pages.dev',
    }

    async function pairDevice(deviceName) {
      const pairingCode = pairing.createCode().code
      const deviceId = randomUUID()
      const response = await worker.fetch(new globalThis.Request('https://192.168.1.50:48375/v1/local/pair', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-local-peer-address': '192.168.1.80',
        },
        body: JSON.stringify({ pairingCode, deviceId, deviceName, platform: 'android' }),
      }), env)
      return { response, deviceId, pairingCode }
    }

    try {
      const first = await pairDevice('手机')
      expect(first.response.status).toBe(200)
      const firstSession = await first.response.json()
      expect(firstSession).toMatchObject({ deviceId: first.deviceId, deviceName: '手机', platform: 'android' })
      expect(firstSession.accessToken).toMatch(/^[A-Za-z0-9_-]{40,50}$/)

      const reusedCodeResponse = await worker.fetch(new globalThis.Request('https://192.168.1.50:48375/v1/local/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-local-peer-address': '192.168.1.80' },
        body: JSON.stringify({
          pairingCode: first.pairingCode,
          deviceId: randomUUID(),
          deviceName: '重放设备',
          platform: 'android',
        }),
      }), env)
      expect(reusedCodeResponse.status).toBe(401)

      const second = await pairDevice('电脑')
      expect(second.response.status).toBe(200)
      const secondSession = await second.response.json()
      expect(secondSession.accountId).toBe(firstSession.accountId)
      expect(secondSession.deviceId).toBe(second.deviceId)

      const devicesResponse = await worker.fetch(new globalThis.Request('https://192.168.1.50:48375/v1/devices', {
        headers: { authorization: `Bearer ${firstSession.accessToken}` },
      }), env)
      expect((await devicesResponse.json()).devices).toHaveLength(2)
      const identityResponse = await worker.fetch(new globalThis.Request('https://192.168.1.50:48375/v1/auth/identities', {
        headers: { authorization: `Bearer ${firstSession.accessToken}` },
      }), env)
      expect(await identityResponse.json()).toEqual({ identities: [] })

      const account = await database.prepare('SELECT auth_source, identity_type FROM cloud_accounts WHERE id = ?')
        .bind(firstSession.accountId).first()
      expect(account).toEqual({ auth_source: 'local_pairing', identity_type: 'email' })
      const sessions = await database.prepare('SELECT token_hash FROM auth_sessions').all()
      expect(sessions.results).toHaveLength(2)
      expect(sessions.results.some(({ token_hash }) => token_hash === firstSession.accessToken)).toBe(false)
    } finally {
      database.close()
    }
  })

  it('rejects malformed or relative server-directory configuration instead of silently switching storage', async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-server-config-'))
    const configPath = path.join(temporaryDirectory, 'local-sync-server.json')
    await writeFile(configPath, '{not-json')
    expect(() => readDataDirectory(configPath, path.join(temporaryDirectory, 'default')))
      .toThrow('LOCAL_SERVER_CONFIG_UNREADABLE')

    await writeFile(configPath, JSON.stringify({ version: 1, dataDirectory: 'relative-folder' }))
    expect(() => readDataDirectory(configPath, path.join(temporaryDirectory, 'default')))
      .toThrow('LOCAL_SERVER_CONFIG_INVALID')
  })
})
