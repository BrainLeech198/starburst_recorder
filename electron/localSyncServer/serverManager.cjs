const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { pathToFileURL } = require('node:url')
const { defaultServerDirectory, resolveServerPaths, summarizeServerDirectory, validateSeparateDirectory } = require('./serverPaths.cjs')
const { openLocalD1 } = require('./sqliteD1.cjs')
const { FilesystemObjectStorage } = require('./filesystemObjectStorage.cjs')
const { applyCloudSyncMigrations } = require('./migrations.cjs')
const { loadOrCreateTlsBundle } = require('./tlsCertificates.cjs')
const { DEFAULT_PORT, listLanIpv4Addresses, listLanIpv4NetworkAdapters, startLocalSyncListeners } = require('./httpServer.cjs')
const { LocalPairingAuthority } = require('./pairingAuthority.cjs')

const DEFAULT_APP_ORIGINS = [
  'app://starburst',
  'https://localhost',
  'https://starburst-recorder.pages.dev',
]

function readDataDirectory(configPath, fallbackDirectory) {
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
    if (
      !config ||
      config.version !== 1 ||
      typeof config.dataDirectory !== 'string' ||
      config.dataDirectory.trim().length === 0 ||
      !path.isAbsolute(config.dataDirectory)
    ) {
      throw new Error('LOCAL_SERVER_CONFIG_INVALID')
    }
    return path.resolve(config.dataDirectory)
  } catch (error) {
    if (error.code === 'ENOENT') return path.resolve(fallbackDirectory)
    if (error.message === 'LOCAL_SERVER_CONFIG_INVALID') throw error
    throw new Error('LOCAL_SERVER_CONFIG_UNREADABLE', { cause: error })
  }
}

async function loadWorkerModule(workerEntryPath) {
  const moduleUrl = pathToFileURL(path.resolve(workerEntryPath)).href
  const imported = await import(moduleUrl)
  if (!imported.default || typeof imported.default.fetch !== 'function') {
    throw new Error('LOCAL_CLOUD_SYNC_WORKER_INVALID')
  }
  return imported.default
}

function currentTrustCertificatePath(tlsDirectory) {
  const statePath = path.join(tlsDirectory, 'authority', 'current.json')
  try {
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'))
    if (typeof state.authorityId !== 'string' || !/^[0-9a-f-]{36}$/i.test(state.authorityId)) return null
    const certificate = path.resolve(tlsDirectory, 'authority', 'versions', state.authorityId, 'authority.cer')
    const versionsDirectory = path.resolve(tlsDirectory, 'authority', 'versions')
    if (path.dirname(certificate) !== versionsDirectory || !fs.existsSync(certificate)) return null
    return certificate
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw new Error('LOCAL_TLS_AUTHORITY_STATE_UNREADABLE', { cause: error })
  }
}

function resolveWorkerRuntimePaths({ appPath, resourcesPath, isPackaged }) {
  const workerRoot = path.resolve(isPackaged ? resourcesPath : appPath, 'worker', 'cloud-sync')
  return {
    entry: path.join(workerRoot, 'src', 'index.js'),
    migrations: path.join(workerRoot, 'migrations'),
  }
}

class LocalSyncServerManager {
  constructor({
    appDataDirectory,
    configPath,
    diaryDatabasePath,
    workerEntryPath,
    migrationsDirectory,
    safeStorage,
    appOrigins = DEFAULT_APP_ORIGINS,
    port = DEFAULT_PORT,
    dependencies = {},
  }) {
    this.appDataDirectory = path.resolve(appDataDirectory)
    this.configPath = path.resolve(configPath)
    this.diaryDatabasePath = path.resolve(diaryDatabasePath)
    this.workerEntryPath = path.resolve(workerEntryPath)
    this.migrationsDirectory = path.resolve(migrationsDirectory)
    this.safeStorage = safeStorage
    this.appOrigins = [...new Set(appOrigins)]
    this.port = port
    this.active = null
    this.pairingAuthority = new LocalPairingAuthority()
    this.dependencies = {
      listAddresses: listLanIpv4Addresses,
      openDatabase: openLocalD1,
      applyMigrations: applyCloudSyncMigrations,
      createStorage: (directory) => new FilesystemObjectStorage(directory),
      loadTls: loadOrCreateTlsBundle,
      loadWorker: loadWorkerModule,
      startListeners: startLocalSyncListeners,
      summarize: summarizeServerDirectory,
      ...dependencies,
    }
  }

  get running() {
    return Boolean(this.active)
  }

  createPairingCode() {
    if (!this.active) throw new Error('LOCAL_SERVER_NOT_RUNNING')
    return this.pairingAuthority.createCode()
  }

  dataDirectory() {
    const fallback = defaultServerDirectory(this.appDataDirectory)
    return validateSeparateDirectory(
      readDataDirectory(this.configPath, fallback),
      this.diaryDatabasePath,
    )
  }

  async getStatus() {
    const dataDirectory = this.dataDirectory()
    const paths = resolveServerPaths(dataDirectory)
    const storage = await this.dependencies.summarize(paths.root)
    return {
      available: true,
      running: Boolean(this.active),
      dataDirectory: paths.root,
      databasePath: paths.database,
      objectsPath: paths.objects,
      port: this.active?.listeners.port ?? this.port,
      addresses: this.active?.listeners.addresses ?? [],
      networkAdapters: listLanIpv4NetworkAdapters(os.networkInterfaces(), this.active?.listeners.addresses ?? []),
      urls: this.active?.listeners.urls ?? [],
      certificateFingerprint: this.active?.tls.fingerprint ?? null,
      serverCertificateFingerprint: this.active?.tls.serverFingerprint ?? null,
      trustCertificatePath: this.active?.tls.rootCertificatePath ?? currentTrustCertificatePath(paths.tls),
      migrationCount: this.active?.migrationCount ?? null,
      storage,
    }
  }

  async start() {
    if (this.active) return this.getStatus()
    const dataDirectory = this.dataDirectory()
    const paths = resolveServerPaths(dataDirectory)
    const addresses = this.dependencies.listAddresses()
    if (addresses.length === 0) throw new Error('LOCAL_SERVER_NO_PRIVATE_IPV4')

    let database = null
    try {
      const tls = await this.dependencies.loadTls({
        tlsDirectory: paths.tls,
        addresses,
        safeStorage: this.safeStorage,
      })
      database = this.dependencies.openDatabase(paths.database)
      const migrationResult = this.dependencies.applyMigrations(database, this.migrationsDirectory)
      const storage = this.dependencies.createStorage(paths.root)
      await storage.initialize()
      const worker = await this.dependencies.loadWorker(this.workerEntryPath)
      const env = {
        DB: database,
        LOCAL_OBJECTS: storage,
        OBJECT_STORAGE_PROVIDER: 'filesystem',
        CLOUD_SYNC_MODE: 'local',
        APP_ALLOWED_ORIGINS: this.appOrigins.join(','),
        LOCAL_PAIRING: this.pairingAuthority,
      }
      const listeners = await this.dependencies.startListeners({
        worker,
        env,
        tlsBundle: tls,
        addresses,
        port: this.port,
      })
      this.active = { database, tls, listeners, migrationCount: migrationResult.total }
      return this.getStatus()
    } catch (error) {
      try { database?.close() } catch { /* Keep the startup failure. */ }
      throw error
    }
  }

  async stop() {
    if (!this.active) return this.getStatus()
    const active = this.active
    try {
      await active.listeners.stop()
    } finally {
      this.pairingAuthority.clear()
      try { active.database.close() } finally { this.active = null }
    }
    return this.getStatus()
  }

  async close() {
    if (!this.active) return
    await this.stop()
  }
}

module.exports = {
  DEFAULT_APP_ORIGINS,
  LocalSyncServerManager,
  currentTrustCertificatePath,
  loadWorkerModule,
  readDataDirectory,
  resolveWorkerRuntimePaths,
}
