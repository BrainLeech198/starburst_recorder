import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { ALL_SECTIONS, emptyPayload } from '@/features/diary/diaryBackup'
import type { BackupZipFile } from '@/features/diary/diaryBackupArchive'
import {
  CloudSnapshotUploadError,
  createCloudBackupArchiveFactory,
  resumeCloudSnapshotUpload,
  uploadCloudSnapshot,
} from './cloudSnapshotUpload'
import type {
  CloudSnapshotUploadCheckpoint,
  CloudSnapshotUploadTransport,
} from './cloudSnapshotUpload'

function zip(bytes: Uint8Array): BackupZipFile {
  return { filename: 'local-test.zip', mime: 'application/zip', chunks: [bytes] }
}

async function bytesOf(chunks: Iterable<Uint8Array>) {
  const parts = [...chunks]
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0))
  let offset = 0
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength }
  return bytes
}

class MockTransport implements CloudSnapshotUploadTransport {
  readonly calls: string[] = []
  readonly uploadedParts: { number: number; length: number; firstByte: number; lastByte: number }[] = []
  failPartOnce = false
  private checkpoint?: CloudSnapshotUploadCheckpoint

  async createUpload(request: CloudSnapshotUploadCheckpoint['request']) {
    this.calls.push('create')
    const session = {
      uploadId: 'upload-1', slot: request.slot, byteLength: request.byteLength,
      partSize: 8 * 1024 * 1024, partCount: request.partSha256.length,
      manifestSha256: 'a'.repeat(64), expiresAt: 2,
    }
    this.checkpoint = { owner: { accountId: 'account-1', deviceId: 'device-1' }, request, session }
    return session
  }

  async uploadPart(_uploadId: string, partNumber: number, bytes: Uint8Array) {
    this.calls.push(`part-${partNumber}`)
    if (this.failPartOnce) {
      this.failPartOnce = false
      throw new Error('network interrupted')
    }
    this.uploadedParts.push({
      number: partNumber,
      length: bytes.byteLength,
      firstByte: bytes[0],
      lastByte: bytes[bytes.byteLength - 1],
    })
    return { uploadId: 'upload-1', partNumber, etag: `etag-${partNumber}` }
  }

  async getUpload() {
    this.calls.push('state')
    if (!this.checkpoint) throw new Error('missing upload')
    return {
      uploadId: 'upload-1', slot: 'instant' as const, status: 'uploading' as const,
      byteLength: this.checkpoint.request.byteLength, partSize: 8 * 1024 * 1024,
      partCount: this.checkpoint.request.partSha256.length, expiresAt: 2,
    }
  }

  async completeUpload() {
    this.calls.push('complete')
    if (!this.checkpoint) throw new Error('missing upload')
    return {
      snapshotId: 'upload-1', slot: this.checkpoint.request.slot,
      byteLength: this.checkpoint.request.byteLength,
      manifestSha256: 'a'.repeat(64), revision: this.checkpoint.request.baseRevision + 1,
      etag: 'object-etag', completedAt: 3,
    }
  }

  async cancelUpload() { this.calls.push('cancel') }
}

describe('cloud snapshot upload', () => {
  const owner = { accountId: 'account-1', deviceId: 'device-1' }
  const sourceState = { sourceEpoch: 1, revision: 0 }

  it('embeds a capture timestamp and explicit source revision in new full ZIPs', async () => {
    const archiveTime = new Date('2026-12-07T04:00:00.000Z')
    const createArchive = createCloudBackupArchiveFactory(
      emptyPayload(), 'test', ALL_SECTIONS, archiveTime, { sourceEpoch: 3, revision: 11 },
    )
    const bytes = await bytesOf(createArchive().chunks)
    const document = JSON.parse(strFromU8(unzipSync(bytes)['backup.json'])) as Record<string, unknown>

    expect(createArchive.archiveMetadataVersion).toBe(1)
    expect(document.cloudSync).toEqual({
      format: 'starburst-cloud-sync-snapshot',
      version: 1,
      capturedAt: archiveTime.getTime(),
      sourceEpoch: 3,
      baseRevision: 11,
      targetRevision: 12,
    })

    const legacyFactory = createCloudBackupArchiveFactory(emptyPayload(), 'test', ALL_SECTIONS, archiveTime)
    expect(legacyFactory.archiveMetadataVersion).toBeUndefined()
  })

  it('persists the session before uploading and resumes the same idempotent upload', async () => {
    const transport = new MockTransport()
    transport.failPartOnce = true
    let saved: CloudSnapshotUploadCheckpoint | undefined
    const createArchive = () => zip(new Uint8Array([1, 2, 3, 4]))

    let interrupted: unknown
    try {
      await uploadCloudSnapshot(transport, owner, sourceState, 'instant', createArchive, async (checkpoint) => {
        saved = checkpoint
        expect(transport.calls).toEqual(['create'])
      })
    } catch (error) {
      interrupted = error
    }

    expect(interrupted).toBeInstanceOf(CloudSnapshotUploadError)
    expect((interrupted as CloudSnapshotUploadError).code).toBe('upload_interrupted')
    expect(saved?.session.uploadId).toBe('upload-1')
    expect(saved?.request).toMatchObject({ sourceEpoch: 1, baseRevision: 0 })
    const completed = await resumeCloudSnapshotUpload(transport, owner, saved!, createArchive)
    expect(completed.snapshotId).toBe('upload-1')
    expect(transport.calls).toEqual(['create', 'part-1', 'state', 'part-1', 'complete'])
    expect(transport.uploadedParts).toHaveLength(1)
  })

  it('refuses to resume a checkpoint against changed archive bytes', async () => {
    const transport = new MockTransport()
    const archive = zip(new Uint8Array([1, 2, 3]))
    let checkpoint: CloudSnapshotUploadCheckpoint | undefined
    await uploadCloudSnapshot(transport, owner, sourceState, 'manual', () => archive, async (value) => { checkpoint = value })

    await expect(resumeCloudSnapshotUpload(transport, owner, checkpoint!, () => zip(new Uint8Array([9, 8, 7]))))
      .rejects.toMatchObject({ code: 'archive_changed' })
    expect(transport.calls).toEqual(['create', 'part-1', 'complete'])
  })

  it('splits arbitrary archive chunks into full 8 MiB parts and one exact final part', async () => {
    const source = new Uint8Array(8 * 1024 * 1024 + 5)
    source[0] = 11
    source[source.length - 1] = 22
    const archive = (): BackupZipFile => ({
      filename: 'large-test.zip',
      mime: 'application/zip',
      chunks: [source.subarray(0, 3 * 1024 * 1024), source.subarray(3 * 1024 * 1024)],
    })
    const transport = new MockTransport()

    await uploadCloudSnapshot(transport, owner, sourceState, 'instant', archive, async () => {})

    expect(transport.uploadedParts.map(({ number, length }) => [number, length])).toEqual([
      [1, 8 * 1024 * 1024],
      [2, 5],
    ])
    expect(transport.uploadedParts[0].firstByte).toBe(11)
    expect(transport.uploadedParts[1].lastByte).toBe(22)
  })

  it('refuses to resume a saved checkpoint under another account or device', async () => {
    const transport = new MockTransport()
    let checkpoint: CloudSnapshotUploadCheckpoint | undefined
    const archive = () => zip(new Uint8Array([1, 2, 3]))
    await uploadCloudSnapshot(transport, owner, sourceState, 'instant', archive, async (value) => { checkpoint = value })

    await expect(resumeCloudSnapshotUpload(
      transport,
      { accountId: 'account-2', deviceId: 'device-1' },
      checkpoint!,
      archive,
    )).rejects.toMatchObject({ code: 'checkpoint_owner_mismatch' })
    expect(transport.calls).toEqual(['create', 'part-1', 'complete'])
  })
})
