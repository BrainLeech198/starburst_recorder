const fs = require('node:fs')
const path = require('node:path')

const SERVER_DIRECTORY_NAME = 'starburst-recorder-server'

function defaultServerDirectory(appDataDirectory) {
  if (typeof appDataDirectory !== 'string' || appDataDirectory.trim().length === 0) {
    throw new TypeError('The Windows AppData directory is required')
  }
  return path.join(path.resolve(appDataDirectory), SERVER_DIRECTORY_NAME)
}

function resolveServerPaths(dataDirectory) {
  if (typeof dataDirectory !== 'string' || dataDirectory.trim().length === 0) {
    throw new TypeError('A local server data directory is required')
  }
  const root = path.resolve(dataDirectory)
  return {
    root,
    database: path.join(root, 'server.sqlite'),
    objects: path.join(root, 'objects'),
    uploads: path.join(root, 'uploads'),
    tls: path.join(root, 'tls'),
  }
}

function canonicalPath(value) {
  const resolved = path.resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function validateSeparateDirectory(serverDirectory, diaryDatabasePath) {
  if (typeof diaryDatabasePath !== 'string' || diaryDatabasePath.trim().length === 0) {
    throw new TypeError('The diary database path is required for isolation checks')
  }
  const serverRoot = path.resolve(serverDirectory)
  const diaryDirectory = path.dirname(path.resolve(diaryDatabasePath))
  if (canonicalPath(serverRoot) === canonicalPath(diaryDirectory)) {
    throw new Error('LOCAL_SERVER_DIRECTORY_MUST_BE_SEPARATE')
  }
  return serverRoot
}

async function scanFiles(directory, totals) {
  let entries
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }

  for (const entry of entries) {
    const filePath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await scanFiles(filePath, totals)
      continue
    }
    if (!entry.isFile()) continue

    const { size } = await fs.promises.stat(filePath)
    totals.totalBytes += size
    if (entry.name.endsWith('.zip')) {
      totals.objectCount += 1
      totals.objectBytes += size
    } else if (entry.name.endsWith('.bin')) {
      totals.pendingUploadBytes += size
    } else if (entry.name === 'server.sqlite' || entry.name === 'server.sqlite-wal') {
      totals.databaseBytes += size
    }
  }
}

async function summarizeServerDirectory(dataDirectory) {
  const root = path.resolve(dataDirectory)
  const totals = {
    objectCount: 0,
    objectBytes: 0,
    pendingUploadBytes: 0,
    databaseBytes: 0,
    totalBytes: 0,
  }
  await scanFiles(root, totals)
  return totals
}

module.exports = {
  SERVER_DIRECTORY_NAME,
  defaultServerDirectory,
  resolveServerPaths,
  summarizeServerDirectory,
  validateSeparateDirectory,
}
