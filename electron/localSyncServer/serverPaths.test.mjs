import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const {
  defaultServerDirectory,
  resolveServerPaths,
  summarizeServerDirectory,
  validateSeparateDirectory,
} = require('./serverPaths.cjs')

let temporaryDirectory

afterEach(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
  temporaryDirectory = undefined
})

describe('local sync server paths', () => {
  it('keeps server files in a sibling directory outside the diary database folder', () => {
    const appData = path.join('C:', 'Users', 'sample', 'AppData', 'Roaming')
    const expectedRoot = path.join(appData, 'starburst-recorder-server')
    const paths = resolveServerPaths(defaultServerDirectory(appData))

    expect(paths).toEqual({
      root: path.resolve(expectedRoot),
      database: path.resolve(expectedRoot, 'server.sqlite'),
      objects: path.resolve(expectedRoot, 'objects'),
      uploads: path.resolve(expectedRoot, 'uploads'),
      tls: path.resolve(expectedRoot, 'tls'),
    })
    expect(() => validateSeparateDirectory(path.dirname(paths.database), path.join(appData, 'starburst-recorder', 'starburst.db')))
      .not.toThrow()
    expect(() => validateSeparateDirectory(path.join(appData, 'starburst-recorder'), path.join(appData, 'starburst-recorder', 'starburst.db')))
      .toThrow('LOCAL_SERVER_DIRECTORY_MUST_BE_SEPARATE')
  })

  it('counts ZIP objects, pending chunks and SQLite files without following symbolic links', async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-server-paths-'))
    const paths = resolveServerPaths(temporaryDirectory)
    await mkdir(paths.objects)
    await mkdir(paths.uploads)
    await mkdir(paths.tls)
    await writeFile(paths.database, 'db')
    await writeFile(`${paths.database}-wal`, 'wal')
    await writeFile(path.join(paths.objects, 'one.zip'), 'zip-one')
    await writeFile(path.join(paths.objects, 'one.json'), '{}')
    await writeFile(path.join(paths.uploads, 'part-1.bin'), 'chunk')
    await writeFile(path.join(paths.tls, 'private-key.enc'), 'encrypted-key')

    const summary = await summarizeServerDirectory(paths.root)
    expect(summary).toEqual({
      objectCount: 1,
      objectBytes: 7,
      pendingUploadBytes: 5,
      databaseBytes: 5,
      totalBytes: 2 + 3 + 7 + 2 + 5 + 13,
    })
  })
})
