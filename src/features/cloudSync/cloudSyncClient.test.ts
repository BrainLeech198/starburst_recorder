import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  CLOUD_SYNC_PART_SIZE_BYTES,
  CloudSyncClientError,
  createCloudSyncClient,
} from './cloudSyncClient'

const snapshotId = 'snapshot-123'
const bytes = new TextEncoder().encode('zip')
const partSha256 = createHash('sha256').update(bytes).digest('hex')
const manifestSha256 = createHash('sha256')
  .update(JSON.stringify({ version: 1, byteLength: bytes.byteLength, partSize: CLOUD_SYNC_PART_SIZE_BYTES, partHashes: [partSha256] }))
  .digest('hex')
const etag = '"zip-etag"'

function manifest() {
  return {
    snapshotId,
    slot: 'instant',
    byteLength: bytes.byteLength,
    partSize: CLOUD_SYNC_PART_SIZE_BYTES,
    partCount: 1,
    partSha256: [partSha256],
    manifestSha256,
    etag,
    createdAt: 10,
    completedAt: 11,
  }
}

function clientWith(fetchImpl: typeof fetch, getAccessToken: () => string | null = () => 'test-session-token') {
  return createCloudSyncClient({
    baseUrl: 'https://cloud.example.test',
    getAccessToken,
    fetchImpl,
  })
}

describe('cloud sync HTTP client', () => {
  it('sends the current session token and the Worker upload contract', async () => {
    let requestInit: RequestInit | undefined
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestInit = init
      return Response.json({
        uploadId: snapshotId,
        slot: 'instant',
        byteLength: bytes.byteLength,
        partSize: CLOUD_SYNC_PART_SIZE_BYTES,
        partCount: 1,
        manifestSha256,
        expiresAt: 100,
      }, { status: 201 })
    }) as unknown as typeof fetch

    const session = await clientWith(fetchImpl).createUpload({
      slot: 'instant',
      byteLength: bytes.byteLength,
      partSha256: [partSha256],
    })

    expect(session.uploadId).toBe(snapshotId)
    expect(new Headers(requestInit?.headers).get('authorization')).toBe('Bearer test-session-token')
    expect(new Headers(requestInit?.headers).has('cache-control')).toBe(false)
    expect(requestInit?.cache).toBe('no-store')
    expect(JSON.parse(String(requestInit?.body))).toEqual({
      slot: 'instant',
      byteLength: bytes.byteLength,
      partSha256: [partSha256],
    })
  })

  it('hashes an upload part locally and sends the checksum header', async () => {
    let requestInit: RequestInit | undefined
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestInit = init
      return Response.json({ uploadId: snapshotId, partNumber: 1, etag })
    }) as unknown as typeof fetch

    await clientWith(fetchImpl).uploadPart(snapshotId, 1, bytes)

    expect(new Headers(requestInit?.headers).get('x-chunk-sha256')).toBe(partSha256)
    expect(new TextDecoder().decode(requestInit?.body as Uint8Array)).toBe('zip')
  })

  it('streams verified archive parts and checks response metadata', async () => {
    const calls: string[] = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith(`/v1/snapshots/${snapshotId}`)) return Response.json(manifest())
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes.subarray(0, 1))
          controller.enqueue(bytes.subarray(1))
          controller.close()
        },
      }), {
        headers: {
          'content-type': 'application/zip',
          'content-length': String(bytes.byteLength),
          etag,
          'x-snapshot-id': snapshotId,
          'x-manifest-sha256': manifestSha256,
        },
      })
    }) as unknown as typeof fetch

    const download = await clientWith(fetchImpl).downloadSnapshot(snapshotId)
    expect(download.body).toBeInstanceOf(ReadableStream)
    const received = new Uint8Array(await new Response(download.body).arrayBuffer())
    expect(received).toEqual(bytes)
    expect(calls).toEqual([
      `https://cloud.example.test/v1/snapshots/${snapshotId}`,
      `https://cloud.example.test/v1/snapshots/${snapshotId}/download`,
    ])
  })

  it('does not emit a part whose SHA-256 does not match the manifest', async () => {
    const badHash = '0'.repeat(64)
    const badManifestHash = createHash('sha256')
      .update(JSON.stringify({
        version: 1,
        byteLength: bytes.byteLength,
        partSize: CLOUD_SYNC_PART_SIZE_BYTES,
        partHashes: [badHash],
      }))
      .digest('hex')
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith(`/v1/snapshots/${snapshotId}`)) {
        return Response.json({ ...manifest(), partSha256: [badHash], manifestSha256: badManifestHash })
      }
      return new Response(bytes, {
        headers: {
          'content-type': 'application/zip',
          'content-length': String(bytes.byteLength),
          etag,
          'x-snapshot-id': snapshotId,
          'x-manifest-sha256': badManifestHash,
        },
      })
    }) as unknown as typeof fetch

    const download = await clientWith(fetchImpl).downloadSnapshot(snapshotId)
    const reader = download.body.getReader()
    await expect(reader.read()).rejects.toMatchObject({ code: 'download_part_checksum_mismatch' })
  })

  it('refuses a manifest for a different snapshot ID', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ ...manifest(), snapshotId: 'another-snapshot' })) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    await expect(client.downloadSnapshot(snapshotId)).rejects.toMatchObject({ code: 'snapshot_id_mismatch' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('requires a session token before making a request', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const client = clientWith(fetchImpl, () => null)

    await expect(client.listSnapshots()).rejects.toMatchObject<Partial<CloudSyncClientError>>({
      code: 'not_authenticated',
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects non-HTTPS remote endpoints', () => {
    expect(() => createCloudSyncClient({
      baseUrl: 'http://cloud.example.test',
      getAccessToken: () => 'token',
    })).toThrowError(CloudSyncClientError)
  })
})
