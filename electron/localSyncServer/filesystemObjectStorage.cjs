const fs = require('node:fs')
const path = require('node:path')
const nodeCrypto = require('node:crypto')
const { Readable, Transform } = require('node:stream')
const { pipeline } = require('node:stream/promises')

function safeVersionId(value) {
  return typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)
}

function keyDigest(key) {
  if (typeof key !== 'string' || key.length === 0 || key.length > 2048) {
    throw new TypeError('Object key is invalid')
  }
  return nodeCrypto.createHash('sha256').update(key).digest('hex')
}

function byteBuffer(value) {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof ArrayBuffer) return Buffer.from(value)
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  throw new TypeError('Multipart object part must be binary data')
}

async function writeJsonAtomic(filePath, value) {
  const tempPath = `${filePath}.${nodeCrypto.randomUUID()}.tmp`
  let handle
  try {
    handle = await fs.promises.open(tempPath, 'wx')
    await handle.writeFile(JSON.stringify(value))
    await handle.sync()
    await handle.close()
    handle = null
    await fs.promises.rename(tempPath, filePath)
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    await fs.promises.rm(tempPath, { force: true })
    throw error
  }
}

class LocalMultipartUpload {
  constructor(storage, key, uploadId, directory, metadata) {
    this.storage = storage
    this.key = key
    this.uploadId = uploadId
    this.directory = directory
    this.metadata = metadata
  }

  async uploadPart(partNumber, body) {
    if (!Number.isSafeInteger(partNumber) || partNumber < 1 || partNumber > 100_000) {
      throw new TypeError('Multipart part number is invalid')
    }
    const bytes = byteBuffer(body)
    if (bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) {
      throw new TypeError('Multipart part size is outside the supported range')
    }
    const etag = `sha256:${nodeCrypto.createHash('sha256').update(bytes).digest('hex')}`
    const destination = path.join(this.directory, `part-${partNumber}.bin`)
    try {
      const existing = await fs.promises.readFile(destination)
      const existingEtag = `sha256:${nodeCrypto.createHash('sha256').update(existing).digest('hex')}`
      if (existingEtag === etag) return { etag }
      // A crash may leave a partial temp part before the Worker records its ETag.
      // It is safe to replace this unfinished part; completed objects are immutable.
      await fs.promises.rm(destination, { force: true })
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    const temporary = `${destination}.${nodeCrypto.randomUUID()}.tmp`
    let handle
    try {
      handle = await fs.promises.open(temporary, 'wx')
      await handle.writeFile(bytes)
      await handle.sync()
      await handle.close()
      handle = null
      await fs.promises.rename(temporary, destination)
    } catch (error) {
      if (handle) await handle.close().catch(() => {})
      await fs.promises.rm(temporary, { force: true })
      throw error
    }
    return { etag }
  }

  async complete(parts) {
    if (!Array.isArray(parts) || parts.length === 0) throw new TypeError('Multipart parts are required')
    const ordered = [...parts].sort((left, right) => left.partNumber - right.partNumber)
    for (let index = 0; index < ordered.length; index += 1) {
      if (ordered[index].partNumber !== index + 1 || typeof ordered[index].etag !== 'string') {
        throw new Error('MULTIPART_PART_SEQUENCE_INVALID')
      }
    }

    const tempObject = path.join(this.directory, 'completed.zip.tmp')
    await fs.promises.rm(tempObject, { force: true })
    const digest = nodeCrypto.createHash('sha256')
    const verifiedPartHashes = []
    let byteLength = 0
    const measure = new Transform({
      transform(chunk, _encoding, callback) {
        byteLength += chunk.byteLength
        digest.update(chunk)
        callback(null, chunk)
      },
    })
    const source = Readable.from((async function* streamParts(directory, orderedParts) {
      for (const part of orderedParts) {
        const partPath = path.join(directory, `part-${part.partNumber}.bin`)
        const bytes = await fs.promises.readFile(partPath)
        const partHash = nodeCrypto.createHash('sha256').update(bytes).digest('hex')
        if (`sha256:${partHash}` !== part.etag) throw new Error('MULTIPART_PART_ETAG_MISMATCH')
        verifiedPartHashes.push(partHash)
        yield bytes
      }
    })(this.directory, ordered))

    try {
      await pipeline(source, measure, fs.createWriteStream(tempObject, { flags: 'wx' }))
      const completedHandle = await fs.promises.open(tempObject, 'r+')
      try { await completedHandle.sync() } finally { await completedHandle.close() }
      const actualDigest = digest.digest('hex')
      const expectedBytes = Number(this.metadata.customMetadata.expectedBytes)
      const expectedManifest = String(this.metadata.customMetadata.manifestSha256 ?? '').toLowerCase()
      const actualManifest = nodeCrypto.createHash('sha256').update(JSON.stringify({
        version: 1,
        byteLength,
        partSize: 8 * 1024 * 1024,
        partHashes: verifiedPartHashes,
      })).digest('hex')
      if (
        !Number.isSafeInteger(expectedBytes) ||
        byteLength !== expectedBytes ||
        !/^[a-f0-9]{64}$/.test(expectedManifest) ||
        actualManifest !== expectedManifest
      ) {
        throw new Error('MULTIPART_OBJECT_VALIDATION_FAILED')
      }

      const versionId = nodeCrypto.randomUUID()
      const objectDirectory = path.join(this.storage.objectsPath, keyDigest(this.key))
      await fs.promises.mkdir(objectDirectory, { recursive: true })
      const objectPath = path.join(objectDirectory, `${versionId}.zip`)
      const metadataPath = path.join(objectDirectory, `${versionId}.json`)
      const objectMetadata = {
        key: this.key,
        versionId,
        byteLength,
        etag: `"${actualDigest}"`,
        contentType: this.metadata.contentType,
        customMetadata: this.metadata.customMetadata,
        completedAt: Date.now(),
      }

      await fs.promises.rename(tempObject, objectPath)
      await writeJsonAtomic(metadataPath, objectMetadata)
      await fs.promises.rm(this.directory, { recursive: true, force: true })
      return versionId
    } catch (error) {
      await fs.promises.rm(tempObject, { force: true })
      throw error
    }
  }

  async abort() {
    await fs.promises.rm(this.directory, { recursive: true, force: true })
  }
}

class FilesystemObjectStorage {
  constructor(rootPath) {
    if (typeof rootPath !== 'string' || rootPath.trim().length === 0) {
      throw new TypeError('A local server data directory is required')
    }
    this.rootPath = path.resolve(rootPath)
    this.uploadsPath = path.join(this.rootPath, 'uploads')
    this.objectsPath = path.join(this.rootPath, 'objects')
    this.requiresVersionId = true
  }

  async initialize() {
    await fs.promises.mkdir(this.uploadsPath, { recursive: true })
    await fs.promises.mkdir(this.objectsPath, { recursive: true })
  }

  uploadDirectory(uploadId) {
    if (!safeVersionId(uploadId)) throw new TypeError('Multipart upload ID is invalid')
    return path.join(this.uploadsPath, uploadId)
  }

  async createMultipartUpload(key, options = {}) {
    await this.initialize()
    const uploadId = nodeCrypto.randomUUID()
    const directory = this.uploadDirectory(uploadId)
    await fs.promises.mkdir(directory, { recursive: false })
    const metadata = {
      key,
      contentType: options.httpMetadata?.contentType ?? 'application/octet-stream',
      customMetadata: options.customMetadata ?? {},
      createdAt: Date.now(),
    }
    await writeJsonAtomic(path.join(directory, 'upload.json'), metadata)
    return new LocalMultipartUpload(this, key, uploadId, directory, metadata)
  }

  async resumeMultipartUpload(key, uploadId) {
    const directory = this.uploadDirectory(uploadId)
    const metadata = JSON.parse(await fs.promises.readFile(path.join(directory, 'upload.json'), 'utf8'))
    if (metadata.key !== key) throw new Error('MULTIPART_UPLOAD_KEY_MISMATCH')
    return new LocalMultipartUpload(this, key, uploadId, directory, metadata)
  }

  async findMetadata(key, versionId = null) {
    const objectDirectory = path.join(this.objectsPath, keyDigest(key))
    let names
    try { names = await fs.promises.readdir(objectDirectory) }
    catch (error) { if (error.code === 'ENOENT') return null; throw error }
    const candidates = names.filter((name) => name.endsWith('.json'))
    const rows = []
    for (const name of candidates) {
      const candidateId = name.slice(0, -5)
      if (!safeVersionId(candidateId) || (versionId && candidateId !== versionId)) continue
      try {
        const metadata = JSON.parse(await fs.promises.readFile(path.join(objectDirectory, name), 'utf8'))
        if (metadata.key === key && metadata.versionId === candidateId) rows.push(metadata)
      } catch {
        // Ignore incomplete or malformed index sidecars; they never become readable objects.
      }
    }
    rows.sort((left, right) => right.completedAt - left.completedAt)
    return rows[0] ?? null
  }

  async objectInfo(metadata) {
    if (!metadata) return null
    const objectPath = path.join(this.objectsPath, keyDigest(metadata.key), `${metadata.versionId}.zip`)
    let stat
    try { stat = await fs.promises.stat(objectPath) }
    catch (error) { if (error.code === 'ENOENT') return null; throw error }
    if (!stat.isFile() || stat.size !== metadata.byteLength) return null
    return {
      size: stat.size,
      httpEtag: metadata.etag,
      versionId: metadata.versionId,
      customMetadata: metadata.customMetadata,
    }
  }

  async head(key, versionId = null) {
    if (versionId !== null && !safeVersionId(versionId)) return null
    return this.objectInfo(await this.findMetadata(key, versionId))
  }

  async get(key, versionId = null) {
    if (versionId !== null && !safeVersionId(versionId)) return null
    const metadata = await this.findMetadata(key, versionId)
    const info = await this.objectInfo(metadata)
    if (!metadata || !info) return null
    const objectPath = path.join(this.objectsPath, keyDigest(key), `${metadata.versionId}.zip`)
    return {
      body: Readable.toWeb(fs.createReadStream(objectPath)),
      size: info.size,
      httpEtag: info.httpEtag,
      versionId: info.versionId,
      customMetadata: info.customMetadata,
    }
  }

  async delete(key, versionId) {
    if (!safeVersionId(versionId)) throw new TypeError('An exact local object version is required')
    const metadata = await this.findMetadata(key, versionId)
    if (!metadata) return
    const directory = path.join(this.objectsPath, keyDigest(key))
    await fs.promises.rm(path.join(directory, `${versionId}.zip`), { force: true })
    await fs.promises.rm(path.join(directory, `${versionId}.json`), { force: true })
  }
}

module.exports = { FilesystemObjectStorage }
