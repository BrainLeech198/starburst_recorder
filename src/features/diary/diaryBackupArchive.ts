import { Zip, ZipDeflate, ZipPassThrough, Unzip, UnzipInflate } from 'fflate'
import { bytesToBase64 } from '@/platform/textChunk'
import {
  ALL_SECTIONS,
  createBackupDocument,
  readBackupValue,
} from './diaryBackup'
import type { BackupPayload, BackupReadResult, BackupSection } from './diaryBackup'

const ARCHIVE_FORMAT = 'starburst-recorder-backup'
const ARCHIVE_VERSION = 1
const MEDIA_KEY = '$sbMedia'
const MEDIA_MIME_KEY = '$sbMime'
const ZIP_MIME = 'application/zip'
const EMPTY_BYTES = new Uint8Array(0)
const ZIP_TAIL_MAX_BYTES = 65_557
const STREAM_CHUNK_CHARS = 64 * 1024
const BASE64_CHUNK_CHARS = 128 * 1024

interface MediaAsset {
  path: string
  mime: string
  data: string
  base64: boolean
}

interface ArchiveEntryMeta {
  path: string
  size: number
  crc32: number
  mime?: string
}

interface ArchiveManifest {
  format: string
  version: number
  files: ArchiveEntryMeta[]
}

export interface BackupZipFile {
  filename: string
  mime: string
  chunks: Iterable<Uint8Array>
}

export interface BackupZipProgress {
  /** Uncompressed JSON and media bytes fed to the ZIP writer; this is a work estimate, not ZIP size. */
  processedBytes: number
  totalBytes: number
}

export interface BackupArchiveReadResult extends BackupReadResult {
  /** ZIP 的已解析对象；解锁加密分区时复用它，避免再拼一份大 JSON。 */
  backupRaw?: unknown
  /** ZIP 附带的同步批次元数据；普通备份没有此字段。 */
  archiveMetadata?: unknown
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function safeExtension(mime: string) {
  const subtype = mime.slice('image/'.length).toLowerCase()
  if (subtype === 'jpeg' || subtype === 'pjpeg') return 'jpg'
  if (subtype === 'svg+xml') return 'svg'
  return /^[a-z0-9]+$/.test(subtype) ? subtype : 'img'
}

function parseImageDataUrl(value: string): Omit<MediaAsset, 'path'> | null {
  if (!value.startsWith('data:image/')) return null
  const comma = value.indexOf(',')
  if (comma < 0) return null
  const header = value.slice(5, comma)
  const [rawMime, ...parameters] = header.split(';')
  const mime = rawMime.toLowerCase()
  if (!/^image\/[a-z0-9.+-]+$/.test(mime)) return null
  const base64 = parameters.some((parameter) => parameter.toLowerCase() === 'base64')
  const data = value.slice(comma + 1)
  if (base64) {
    // Browser-generated dataURL uses standard base64 without whitespace. Reject malformed
    // input before the system file picker opens, rather than leaving a partial ZIP behind.
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || data.length % 4 === 1) return null
    return { mime, data, base64 }
  }
  try {
    return { mime, data: decodeURIComponent(data), base64 }
  } catch {
    return null
  }
}

function* jsonString(value: string): Generator<string> {
  yield '"'
  let part = ''
  const flushAt = STREAM_CHUNK_CHARS
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    let escaped: string
    switch (code) {
      case 0x22:
        escaped = '\\"'
        break
      case 0x5c:
        escaped = '\\\\'
        break
      case 0x08:
        escaped = '\\b'
        break
      case 0x0c:
        escaped = '\\f'
        break
      case 0x0a:
        escaped = '\\n'
        break
      case 0x0d:
        escaped = '\\r'
        break
      case 0x09:
        escaped = '\\t'
        break
      default:
        if (code < 0x20) {
          escaped = `\\u${code.toString(16).padStart(4, '0')}`
        } else if (code >= 0xd800 && code <= 0xdbff) {
          const next = value.charCodeAt(index + 1)
          if (next >= 0xdc00 && next <= 0xdfff) {
            escaped = value[index] + value[index + 1]
            index += 1
          } else {
            escaped = `\\u${code.toString(16)}`
          }
        } else if (code >= 0xdc00 && code <= 0xdfff) {
          escaped = `\\u${code.toString(16)}`
        } else {
          escaped = value[index]
        }
    }
    part += escaped
    if (part.length >= flushAt) {
      yield part
      part = ''
    }
  }
  if (part) yield part
  yield '"'
}

function* jsonFragments(
  value: unknown,
  getMedia: (dataUrl: string) => { [MEDIA_KEY]: string; [MEDIA_MIME_KEY]: string },
  imageValue = false,
): Generator<string> {
  if (value === null) {
    yield 'null'
    return
  }
  if (typeof value === 'string') {
    const parsed = imageValue ? parseImageDataUrl(value) : null
    if (parsed) yield* jsonFragments(getMedia(value), getMedia)
    else yield* jsonString(value)
    return
  }
  if (typeof value === 'boolean') {
    yield value ? 'true' : 'false'
    return
  }
  if (typeof value === 'number') {
    yield Number.isFinite(value) ? String(value) : 'null'
    return
  }
  if (typeof value !== 'object') {
    yield 'null'
    return
  }
  if (Array.isArray(value)) {
    yield '['
    for (let index = 0; index < value.length; index += 1) {
      if (index > 0) yield ','
      yield* jsonFragments(value[index], getMedia, imageValue)
    }
    yield ']'
    return
  }

  const record = value as Record<string, unknown>
  const keys = Object.keys(record).filter((key) => {
    const item = record[key]
    return item !== undefined && typeof item !== 'function' && typeof item !== 'symbol'
  })
  yield '{'
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index]
    if (index > 0) yield ','
    yield* jsonString(key)
    yield ':'
    yield* jsonFragments(record[key], getMedia, key === 'dataUrl' || key === 'photo' || key === 'photos')
  }
  yield '}'
}

function* encodeFragments(fragments: Iterable<string>): Generator<Uint8Array> {
  const encoder = new TextEncoder()
  let pending = ''
  for (const fragment of fragments) {
    pending += fragment
    while (pending.length >= STREAM_CHUNK_CHARS) {
      let end = STREAM_CHUNK_CHARS
      const last = pending.charCodeAt(end - 1)
      if (last >= 0xd800 && last <= 0xdbff) end -= 1
      yield encoder.encode(pending.slice(0, end))
      pending = pending.slice(end)
    }
  }
  if (pending) yield encoder.encode(pending)
}

function* textBytes(text: string): Generator<Uint8Array> {
  const encoder = new TextEncoder()
  for (let start = 0; start < text.length; ) {
    let end = Math.min(text.length, start + STREAM_CHUNK_CHARS)
    if (end < text.length) {
      const last = text.charCodeAt(end - 1)
      if (last >= 0xd800 && last <= 0xdbff) end -= 1
    }
    yield encoder.encode(text.slice(start, end))
    start = end
  }
}

function* imageBytes(asset: MediaAsset): Generator<Uint8Array> {
  if (!asset.base64) {
    const bytes = new TextEncoder().encode(asset.data)
    for (let start = 0; start < bytes.length; start += 96 * 1024) {
      yield bytes.subarray(start, Math.min(bytes.length, start + 96 * 1024))
    }
    return
  }

  for (let start = 0; start < asset.data.length; start += BASE64_CHUNK_CHARS) {
    const base64 = asset.data.slice(start, Math.min(asset.data.length, start + BASE64_CHUNK_CHARS))
    const decoded = atob(base64)
    const bytes = new Uint8Array(decoded.length)
    for (let index = 0; index < decoded.length; index += 1) {
      bytes[index] = decoded.charCodeAt(index)
    }
    yield bytes
  }
}

function utf8ByteLength(value: string) {
  let bytes = 0
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x7f) bytes += 1
    else if (code <= 0x7ff) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        index += 1
      } else bytes += 3
    } else bytes += 3
  }
  return bytes
}

function mediaByteLength(asset: MediaAsset) {
  if (!asset.base64) return utf8ByteLength(asset.data)
  const padding = asset.data.endsWith('==') ? 2 : asset.data.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((asset.data.length * 3) / 4) - padding)
}

function crcTable() {
  const table = new Uint32Array(256)
  for (let value = 0; value < table.length; value += 1) {
    let crc = value
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
    }
    table[value] = crc >>> 0
  }
  return table
}

const CRC_TABLE = crcTable()

/** CRC-32 in ZIP's standard form; accepts the previous finalized value for streaming updates. */
function updateCrc32(previous: number, bytes: Uint8Array) {
  let crc = (previous ^ 0xffffffff) >>> 0
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function* createArchiveChunks(
  backupBytes: Iterable<Uint8Array>,
  assets: Map<string, MediaAsset>,
  archiveTime = new Date(),
  progress?: { totalBytes: number; onProgress: (progress: BackupZipProgress) => void },
): Generator<Uint8Array> {
  const pending: Uint8Array[] = []
  let streamError: Error | null = null
  const archive = new Zip((error, chunk) => {
    if (error) streamError = error
    else if (chunk?.length) pending.push(chunk)
  })
  const files: ArchiveEntryMeta[] = []
  let processedBytes = 0
  let lastReportedBytes = 0
  const reportProgress = (byteLength: number) => {
    if (!progress) return
    processedBytes += byteLength
    if (processedBytes - lastReportedBytes >= 1024 * 1024) {
      lastReportedBytes = processedBytes
      progress.onProgress({ processedBytes, totalBytes: progress.totalBytes })
    }
  }
  const drain = function* () {
    if (streamError) throw streamError
    while (pending.length > 0) {
      yield pending.shift()!
    }
  }

  const backup = new ZipDeflate('backup.json', { level: 6 })
  backup.mtime = archiveTime
  archive.add(backup)
  yield* drain()
  for (const chunk of backupBytes) {
    backup.push(chunk)
    reportProgress(chunk.byteLength)
    yield* drain()
  }
  backup.push(EMPTY_BYTES, true)
  yield* drain()
  files.push({ path: backup.filename, size: backup.size, crc32: backup.crc >>> 0 })

  for (const asset of assets.values()) {
    const path = asset.path
    const entry = new ZipPassThrough(path)
    entry.mtime = archiveTime
    archive.add(entry)
    yield* drain()
    for (const chunk of imageBytes(asset)) {
      entry.push(chunk)
      reportProgress(chunk.byteLength)
      yield* drain()
    }
    entry.push(EMPTY_BYTES, true)
    yield* drain()
    files.push({ path, size: entry.size, crc32: entry.crc >>> 0, mime: asset.mime })
  }

  const manifest: ArchiveManifest = {
    format: ARCHIVE_FORMAT,
    version: ARCHIVE_VERSION,
    files,
  }
  const manifestEntry = new ZipDeflate('manifest.json', { level: 6 })
  manifestEntry.mtime = archiveTime
  archive.add(manifestEntry)
  yield* drain()
  for (const chunk of textBytes(JSON.stringify(manifest))) {
    manifestEntry.push(chunk)
    yield* drain()
  }
  manifestEntry.push(EMPTY_BYTES, true)
  yield* drain()
  archive.end()
  yield* drain()
  if (progress && processedBytes > lastReportedBytes) {
    progress.onProgress({ processedBytes, totalBytes: progress.totalBytes })
  }
}

function zipName(kind: string, now: Date) {
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`
  return `星芒记录者-${kind}-${stamp}.zip`
}

export function buildBackupZip(
  payload: BackupPayload,
  kind = '数据备份',
  sections: BackupSection[] = ALL_SECTIONS,
  archiveTime = new Date(),
  archiveMetadata?: Record<string, unknown>,
  onProgress?: (progress: BackupZipProgress) => void,
): BackupZipFile {
  const now = archiveTime
  const document = createBackupDocument(payload, sections, now, archiveMetadata)
  const assetsByDataUrl = new Map<string, MediaAsset>()
  let nextAsset = 1
  const getMedia = (dataUrl: string) => {
    let asset = assetsByDataUrl.get(dataUrl)
    if (!asset) {
      const parsed = parseImageDataUrl(dataUrl)
      if (!parsed) throw new Error('备份中有无法读取的图片数据')
      const path = `media/${String(nextAsset++).padStart(6, '0')}.${safeExtension(parsed.mime)}`
      asset = { path, ...parsed }
      assetsByDataUrl.set(dataUrl, asset)
    }
    return { [MEDIA_KEY]: asset.path, [MEDIA_MIME_KEY]: asset.mime }
  }
  let totalProgressBytes = 0
  if (onProgress) {
    const encoder = new TextEncoder()
    for (const fragment of jsonFragments(document, getMedia)) {
      totalProgressBytes += encoder.encode(fragment).byteLength
    }
    for (const asset of assetsByDataUrl.values()) totalProgressBytes += mediaByteLength(asset)
  }
  const chunks = createArchiveChunks(
    encodeFragments(jsonFragments(document, getMedia)),
    assetsByDataUrl,
    now,
    onProgress ? { totalBytes: totalProgressBytes, onProgress } : undefined,
  )
  return { filename: zipName(kind, now), mime: ZIP_MIME, chunks }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

interface MediaReference {
  mime: string
  assign: (value: string) => void
}

function collectMediaReferences(root: unknown) {
  const references = new Map<string, MediaReference[]>()
  const visit = (value: unknown, parent?: Record<string, unknown> | unknown[], key?: string | number) => {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) visit(value[index], value, index)
      return
    }
    if (!isRecord(value)) return
    const path = value[MEDIA_KEY]
    const mime = value[MEDIA_MIME_KEY]
    const keys = Object.keys(value)
    const isReference =
      keys.length === 2 &&
      typeof path === 'string' &&
      /^media\/\d{6,}\.[a-z0-9]+$/.test(path) &&
      typeof mime === 'string' &&
      /^image\/[a-z0-9.+-]+$/.test(mime)
    if (isReference && parent !== undefined && key !== undefined) {
      const referencesForPath = references.get(path) ?? []
      referencesForPath.push({
        mime,
        assign: (dataUrl) => {
          if (Array.isArray(parent)) parent[Number(key)] = dataUrl
          else parent[key as string] = dataUrl
        },
      })
      references.set(path, referencesForPath)
      return
    }
    for (const [childKey, child] of Object.entries(value)) visit(child, value, childKey)
  }
  visit(root)
  return references
}

function hasZipEndRecord(bytes: Uint8Array) {
  for (let index = bytes.length - 22; index >= 0; index -= 1) {
    if (
      bytes[index] === 0x50 &&
      bytes[index + 1] === 0x4b &&
      bytes[index + 2] === 0x05 &&
      bytes[index + 3] === 0x06
    ) {
      const commentLength = bytes[index + 20] | (bytes[index + 21] << 8)
      if (index + 22 + commentLength === bytes.length) return true
    }
  }
  return false
}

function createRollingTail() {
  const bytes = new Uint8Array(ZIP_TAIL_MAX_BYTES)
  let writeAt = 0
  let length = 0

  return {
    append(chunk: Uint8Array) {
      if (chunk.byteLength >= bytes.length) {
        bytes.set(chunk.subarray(chunk.byteLength - bytes.length))
        writeAt = 0
        length = bytes.length
        return
      }
      let sourceAt = 0
      while (sourceAt < chunk.byteLength) {
        const count = Math.min(bytes.length - writeAt, chunk.byteLength - sourceAt)
        bytes.set(chunk.subarray(sourceAt, sourceAt + count), writeAt)
        writeAt = (writeAt + count) % bytes.length
        sourceAt += count
        length = Math.min(bytes.length, length + count)
      }
    },
    finish() {
      const result = new Uint8Array(length)
      const startAt = length === bytes.length ? writeAt : 0
      const firstLength = Math.min(length, bytes.length - startAt)
      result.set(bytes.subarray(startAt, startAt + firstLength))
      if (firstLength < length) result.set(bytes.subarray(0, length - firstLength), firstLength)
      return result
    },
  }
}

function badArchive(): BackupArchiveReadResult {
  return { ...readBackupValue(null), backupRaw: undefined }
}

function parseManifest(text: string): ArchiveManifest | null {
  try {
    const raw: unknown = JSON.parse(text)
    if (!isRecord(raw) || raw.format !== ARCHIVE_FORMAT || raw.version !== ARCHIVE_VERSION) return null
    if (!Array.isArray(raw.files)) return null
    const files: ArchiveEntryMeta[] = []
    for (const candidate of raw.files) {
      if (!isRecord(candidate)) return null
      if (
        typeof candidate.path !== 'string' ||
        typeof candidate.size !== 'number' ||
        !Number.isSafeInteger(candidate.size) ||
        candidate.size < 0 ||
        typeof candidate.crc32 !== 'number' ||
        !Number.isInteger(candidate.crc32) ||
        candidate.crc32 < 0 ||
        candidate.crc32 > 0xffffffff
      ) {
        return null
      }
      files.push({
        path: candidate.path,
        size: candidate.size,
        crc32: candidate.crc32,
        ...(typeof candidate.mime === 'string' ? { mime: candidate.mime } : {}),
      })
    }
    return { format: ARCHIVE_FORMAT, version: ARCHIVE_VERSION, files }
  } catch {
    return null
  }
}

function finishBase64(chunks: string[], remainder: Uint8Array, mime: string) {
  if (remainder.length) chunks.push(bytesToBase64(remainder))
  return `data:${mime};base64,${chunks.join('')}`
}

/** Parse an archive directly from a stream; the rolling tail checks ZIP directory termination. */
export async function readBackupZipStream(
  stream: ReadableStream<Uint8Array>,
  byteLength: number,
): Promise<BackupArchiveReadResult> {
  if (!Number.isSafeInteger(byteLength) || byteLength < 22) {
    try {
      await stream.cancel()
    } catch {
      // The caller may have already locked or closed this stream.
    }
    return badArchive()
  }

  const unzip = new Unzip()
  unzip.register(UnzipInflate)
  const actualFiles = new Map<string, { size: number; crc32: number }>()
  let root: unknown
  let references = new Map<string, MediaReference[]>()
  let manifestText = ''
  let streamError: unknown
  let backupSeen = false
  let manifestSeen = false
  const mediaSeen = new Set<string>()
  let filesBeforeBackup = false
  const seenEntries = new Set<string>()

  unzip.onfile = (entry) => {
    const path = entry.name
    if (seenEntries.has(path)) {
      streamError = new Error('ZIP 内有重复文件名')
      return
    }
    seenEntries.add(path)
    if (path === 'manifest.json') manifestSeen = true
    else if (path === 'backup.json') backupSeen = true
    else if (!backupSeen && !path.endsWith('/')) filesBeforeBackup = true

    let size = 0
    let crc32 = 0
    const decoder = path === 'backup.json' || path === 'manifest.json' ? new TextDecoder() : null
    const textParts: string[] = []
    const base64Parts: string[] = []
    let remainder = new Uint8Array(0)
    const mediaRefs = references.get(path) ?? []
    const isMedia = /^media\/\d{6,}\.[a-z0-9]+$/.test(path)

    entry.ondata = (error, chunk, final) => {
      if (error) {
        streamError = error
        return
      }
      if (chunk?.length) {
        size += chunk.length
        crc32 = updateCrc32(crc32, chunk)
        if (decoder) {
          textParts.push(decoder.decode(chunk, { stream: !final }))
        } else if (isMedia && mediaRefs.length > 0) {
          const combined = new Uint8Array(remainder.length + chunk.length)
          combined.set(remainder)
          combined.set(chunk, remainder.length)
          const aligned = final ? combined.length : combined.length - (combined.length % 3)
          if (aligned > 0) base64Parts.push(bytesToBase64(combined.subarray(0, aligned)))
          remainder = combined.slice(aligned)
        }
      }
      if (!final) return
      if (decoder) {
        textParts.push(decoder.decode())
        const text = textParts.join('')
        if (path === 'backup.json') {
          try {
            root = JSON.parse(text)
            references = collectMediaReferences(root)
          } catch (caught) {
            streamError = caught
          }
        } else {
          manifestText = text
        }
      } else if (isMedia && mediaRefs.length > 0) {
        const dataUrl = finishBase64(base64Parts, remainder, mediaRefs[0].mime)
        for (const reference of mediaRefs) {
          if (reference.mime !== mediaRefs[0].mime) {
            streamError = new Error('媒体类型不匹配')
            return
          }
          reference.assign(dataUrl)
        }
        mediaSeen.add(path)
      }
      actualFiles.set(path, { size, crc32 })
    }
    try {
      entry.start()
    } catch (caught) {
      streamError = caught
    }
  }

  const reader = stream.getReader()
  const rollingTail = createRollingTail()
  let totalBytes = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      totalBytes += next.value.byteLength
      if (totalBytes > byteLength) throw new Error('备份长度超出声明值')
      rollingTail.append(next.value)
      unzip.push(next.value)
      if (streamError) throw streamError
    }
    unzip.push(EMPTY_BYTES, true)
    if (streamError) throw streamError
  } catch {
    try {
      await reader.cancel()
    } catch {
      // Preserve the invalid-archive result when a source stream has already failed.
    }
    return badArchive()
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // The stream may have already released its reader after an error.
    }
  }

  if (totalBytes !== byteLength || !hasZipEndRecord(rollingTail.finish())) return badArchive()
  if (!backupSeen || !manifestSeen || filesBeforeBackup || !isRecord(root)) return badArchive()
  const manifest = parseManifest(manifestText)
  if (!manifest || !manifest.files.some((item) => item.path === 'backup.json')) return badArchive()
  const manifestPaths = new Set(manifest.files.map((item) => item.path))
  if (manifestPaths.size !== manifest.files.length || actualFiles.size !== manifestPaths.size + 1) {
    return badArchive()
  }
  for (const expected of manifest.files) {
    const actual = actualFiles.get(expected.path)
    if (!actual || actual.size !== expected.size || actual.crc32 !== expected.crc32) return badArchive()
  }
  for (const path of references.keys()) {
    if (!manifestPaths.has(path) || !mediaSeen.has(path)) return badArchive()
  }
  for (const path of manifestPaths) {
    if (path !== 'backup.json' && !path.startsWith('media/')) return badArchive()
    if (path.startsWith('media/') && !references.has(path)) return badArchive()
  }

  const result = readBackupValue(root)
  if (!result.ok) {
    return {
      ...result,
      backupRaw: undefined,
      ...(Object.prototype.hasOwnProperty.call(root, 'cloudSync') ? { archiveMetadata: root.cloudSync } : {}),
    }
  }
  return {
    ...result,
    ...(Object.prototype.hasOwnProperty.call(root, 'cloudSync') ? { archiveMetadata: root.cloudSync } : {}),
    ...(Object.keys(result.payload.encryptedSections ?? {}).length > 0 ? { backupRaw: root } : {}),
  }
}

/** Streaming ZIP import. Images are restored directly into parsed records one file at a time. */
export function readBackupZip(file: Blob): Promise<BackupArchiveReadResult> {
  return readBackupZipStream(file.stream(), file.size)
}

/** 小型纯文本备份仍按流式 ZIP 写出，不额外构造整份 ZIP 字节数组。 */
export function buildBackupZipFromJson(
  filename: string,
  json: string,
  onProgress?: (progress: BackupZipProgress) => void,
): BackupZipFile {
  return {
    filename: filename.replace(/\.json$/i, '.zip'),
    mime: ZIP_MIME,
    chunks: createArchiveChunks(
      textBytes(json),
      new Map(),
      new Date(),
      onProgress ? { totalBytes: utf8ByteLength(json), onProgress } : undefined,
    ),
  }
}
