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
    sourceEpoch: 2,
    revision: 7,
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
  it('pairs only with an explicitly enabled private HTTPS server and omits existing authorization', async () => {
    const device = {
      deviceId: '00000000-0000-4000-8000-000000000031',
      deviceName: 'Local phone',
      platform: 'android' as const,
    }
    const response = {
      accountId: '00000000-0000-4000-8000-000000000032',
      deviceId: device.deviceId,
      accessToken: 'new-local-session-token-that-is-long-enough',
      expiresAt: 200,
      deviceName: device.deviceName,
      platform: device.platform,
    }
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return Response.json(response)
    }) as unknown as typeof fetch
    const client = createCloudSyncClient({
      baseUrl: 'https://192.168.1.20:48375',
      localPairingEnabled: true,
      getAccessToken: () => 'previous-session-token',
      fetchImpl,
    })

    await expect(client.verifyLocalPairing('1234567', device))
      .rejects.toMatchObject({ code: 'invalid_local_pairing_request' })
    expect(fetchImpl).not.toHaveBeenCalled()

    await expect(client.verifyLocalPairing('01234567', device)).resolves.toEqual(response)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://192.168.1.20:48375/v1/local/pair')
    expect(calls[0].init?.method).toBe('POST')
    expect(new Headers(calls[0].init?.headers).has('authorization')).toBe(false)
    expect(calls[0].init?.credentials).toBe('omit')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ pairingCode: '01234567', ...device })
  })

  it('rejects disabled pairing and non-private or ambiguous endpoints before sending a code', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const device = {
      deviceId: '00000000-0000-4000-8000-000000000033',
      deviceName: 'Local phone',
      platform: 'android' as const,
    }
    const disabledClient = createCloudSyncClient({
      baseUrl: 'https://192.168.1.20:48375',
      getAccessToken: () => null,
      fetchImpl,
    })
    await expect(disabledClient.verifyLocalPairing('01234567', device))
      .rejects.toMatchObject({ code: 'local_pairing_disabled' })

    for (const baseUrl of [
      'https://cloud.example.test:48375',
      'https://192.168.1.20',
      'https://192.168.1.20:0',
      'https://192.168.1.20:1023',
      'https://192.168.1.20:65536',
      'https://192.168.001.020:48375',
      'https://172.15.0.1:48375',
      'https://172.32.0.1:48375',
      'https://8.8.8.8:48375',
    ]) {
      expect(() => createCloudSyncClient({
        baseUrl,
        localPairingEnabled: true,
        getAccessToken: () => null,
        fetchImpl,
      })).toThrowError(CloudSyncClientError)
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('lists and reads a logical recovery point with its baseline and ordered batches', async () => {
    const recoveryPointId = '00000000-0000-4000-8000-000000000010'
    const baselineId = '00000000-0000-4000-8000-000000000011'
    const uploadId = '00000000-0000-4000-8000-000000000012'
    const point = {
      recoveryPointId, kind: 'instant', sourceEpoch: 2, baseRevision: 4, revision: 5, capturedAt: 120,
    }
    const manifest = {
      ...point,
      baseline: {
        snapshotId: baselineId, sourceEpoch: 2, revision: 4, byteLength: 3,
        manifestSha256: 'a'.repeat(64), completedAt: 100,
      },
    }
    const page = {
      recoveryPointId, sourceEpoch: 2, baseRevision: 4, revision: 5, afterRevision: 4,
      nextRevision: 5, hasMore: false,
      batches: [{ revision: 5, uploadId, sourceEpoch: 2, baseRevision: 4, createdAt: 110 }],
    }
    const calls: string[] = []
    const client = clientWith((async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/v1/recovery-points')) return Response.json({ points: [point] })
      if (url.endsWith(`/v1/recovery-points/${recoveryPointId}`)) return Response.json(manifest)
      return Response.json(page)
    }) as unknown as typeof fetch)

    expect(await client.listRecoveryPoints()).toEqual([point])
    expect(await client.getRecoveryPointManifest(recoveryPointId)).toEqual(manifest)
    expect(await client.listRecoveryPointBatches(recoveryPointId, 4)).toEqual(page)
    expect(calls).toEqual([
      'https://cloud.example.test/v1/recovery-points',
      `https://cloud.example.test/v1/recovery-points/${recoveryPointId}`,
      `https://cloud.example.test/v1/recovery-points/${recoveryPointId}/batches?afterRevision=4`,
    ])
  })

  it('rejects a recovery-point batch gap and invalid identifiers before fetching', async () => {
    const recoveryPointId = '00000000-0000-4000-8000-000000000020'
    const fetchImpl = vi.fn(async () => Response.json({
      recoveryPointId, sourceEpoch: 2, baseRevision: 4, revision: 6, afterRevision: 4,
      nextRevision: 6, hasMore: false,
      batches: [{
        revision: 6, uploadId: '00000000-0000-4000-8000-000000000021',
        sourceEpoch: 2, baseRevision: 5, createdAt: 110,
      }],
    })) as unknown as typeof fetch
    const client = clientWith(fetchImpl)
    await expect(client.listRecoveryPointBatches(recoveryPointId, 4)).rejects.toMatchObject({
      code: 'invalid_recovery_point_batch_chain',
    })
    await expect(client.getRecoveryPointManifest('bad-id')).rejects.toMatchObject({ code: 'invalid_id' })
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('lists a contiguous incremental batch page and rejects a forged gap', async () => {
    const uploadId = '00000000-0000-4000-8000-000000000001'
    const page = {
      sourceEpoch: 2,
      revision: 1,
      afterRevision: 0,
      nextRevision: 1,
      hasMore: false,
      batches: [{ revision: 1, uploadId, sourceEpoch: 2, baseRevision: 0, createdAt: 100 }],
    }
    const calls: string[] = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return Response.json(page)
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    expect(await client.listChangeBatches(0)).toEqual(page)
    expect(calls).toEqual(['https://cloud.example.test/v1/sync/batches?afterRevision=0'])

    const gapClient = clientWith((async () => Response.json({
      ...page,
      batches: [{ ...page.batches[0], revision: 2 }],
      nextRevision: 2,
      revision: 2,
    })) as unknown as typeof fetch)
    await expect(gapClient.listChangeBatches(0)).rejects.toMatchObject({ code: 'invalid_change_batch_chain' })
  })

  it('creates incremental uploads through the isolated change-batch route', async () => {
    const calls: string[] = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return Response.json({
        uploadId: '00000000-0000-4000-8000-000000000001',
        archiveKind: 'changes',
        slot: 'instant',
        byteLength: bytes.byteLength,
        partSize: CLOUD_SYNC_PART_SIZE_BYTES,
        partCount: 1,
        manifestSha256,
        expiresAt: 200,
      }, { status: 201 })
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)
    const session = await client.createUpload({
      archiveKind: 'changes', slot: 'instant', sourceEpoch: 2, baseRevision: 0,
      byteLength: bytes.byteLength, partSha256: [partSha256],
    })

    expect(session.archiveKind).toBe('changes')
    expect(calls).toEqual(['https://cloud.example.test/v1/sync/batches/uploads'])
  })

  it('reads device source state and promotes the current device with compare-and-set fields', async () => {
    const calls: Array<{ url: string; body: unknown }> = []
    const state = {
      primaryDeviceId: 'device-a', sourceEpoch: 4, revision: 9,
      devices: [{
        deviceId: 'device-a', deviceName: 'Phone', platform: 'android',
        firstSeenAt: 1, lastSeenAt: 2, revokedAt: null, isPrimary: true,
      }],
    }
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null })
      return Response.json(state)
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    expect(await client.getDevices()).toEqual(state)
    expect(await client.becomePrimary({ sourceEpoch: 4, revision: 9 })).toEqual(state)
    expect(calls.map(({ url, body }) => [url, body])).toEqual([
      ['https://cloud.example.test/v1/devices', null],
      ['https://cloud.example.test/v1/devices/primary', { expectedSourceEpoch: 4, expectedRevision: 9 }],
    ])
  })

  it('revokes a selected device and returns the refreshed account device state', async () => {
    const calls: Array<{ url: string; method: string | undefined }> = []
    const state = {
      primaryDeviceId: 'device-a', sourceEpoch: 4, revision: 9,
      devices: [
        { deviceId: 'device-a', deviceName: 'Phone', platform: 'android', firstSeenAt: 1, lastSeenAt: 2, revokedAt: null, isPrimary: true },
        { deviceId: 'device-b', deviceName: 'Tablet', platform: 'android', firstSeenAt: 3, lastSeenAt: 4, revokedAt: 10, isPrimary: false },
      ],
    }
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method })
      return Response.json(state)
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    expect(await client.revokeDevice('device-b')).toEqual(state)
    expect(calls).toEqual([{
      url: 'https://cloud.example.test/v1/devices/device-b/revoke',
      method: 'POST',
    }])
  })

  it('lists and downloads a trashed recovery snapshot through the integrity-checked path', async () => {
    const calls: string[] = []
    const trashedId = 'snapshot-in-trash'
    const archivedManifest = {
      ...manifest(),
      snapshotId: trashedId,
    }
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/v1/snapshots/trash')) {
        return Response.json({ snapshots: [{
          snapshotId: trashedId, slot: 'manual', byteLength: bytes.byteLength,
          manifestSha256, sourceEpoch: 2, revision: 7, createdAt: 10, completedAt: 11, trashedAt: 12, expiresAt: 13,
        }] })
      }
      if (url.endsWith(`/v1/snapshots/trash/${trashedId}`)) return Response.json(archivedManifest)
      return new Response(new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close() } }), {
        headers: {
          'content-length': String(bytes.byteLength), 'content-type': 'application/zip',
          'x-snapshot-id': trashedId, 'x-manifest-sha256': manifestSha256, etag,
        },
      })
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    const [trashed] = await client.listTrashSnapshots()
    expect(trashed).toMatchObject({ snapshotId: trashedId, trashedAt: 12, expiresAt: 13 })
    const download = await client.downloadTrashedSnapshot(trashedId)
    const chunks: Uint8Array[] = []
    for await (const chunk of download.body) chunks.push(chunk)
    expect(Buffer.concat(chunks).toString()).toBe('zip')
    expect(calls).toEqual([
      'https://cloud.example.test/v1/snapshots/trash',
      `https://cloud.example.test/v1/snapshots/trash/${trashedId}`,
      `https://cloud.example.test/v1/snapshots/trash/${trashedId}/download`,
    ])
  })

  it('requests and verifies an email OTP without forwarding an old session token', async () => {
    const calls: Array<{ url: string; headers: Headers; body: unknown }> = []
    const challengeId = '00000000-0000-4000-8000-000000000001'
    const accountId = '00000000-0000-4000-8000-000000000002'
    const deviceId = '00000000-0000-4000-8000-000000000003'
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        headers: new Headers(init?.headers),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      })
      if (String(input).endsWith('/v1/auth/otp/request')) {
        return Response.json({
          challengeId,
          expiresAt: 100,
          resendAfterSeconds: 60,
          delivery: 'email',
          channel: 'email',
        })
      }
      return Response.json({
        accountId,
        deviceId,
        accessToken: 'new-opaque-session-token-that-is-long-enough',
        expiresAt: 200,
        deviceName: 'Test device',
        platform: 'web',
      })
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    const challenge = await client.requestOtp('email', ' User@Example.com ')
    expect(challenge.delivery).toBe('email')
    expect(challenge.debugCode).toBeUndefined()
    const login = await client.verifyOtp('email', 'User@Example.com', challenge.challengeId, '123456', {
      deviceId,
      deviceName: 'Test device',
      platform: 'web',
    })

    expect(login.accountId).toBe(accountId)
    expect(calls).toHaveLength(2)
    for (const call of calls) {
      expect(call.headers.has('authorization')).toBe(false)
      expect(call.headers.get('cache-control')).toBe(null)
      expect(call.url).toMatch(/\/v1\/auth\/otp\//)
    }
    expect(calls[0].body).toEqual({ channel: 'email', identifier: 'user@example.com' })
    expect(calls[1].body).toMatchObject({ channel: 'email', identifier: 'user@example.com', challengeId, code: '123456', deviceId })
  })

  it('lists linked identities and verifies a requested identity link', async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = []
    const challengeId = '00000000-0000-4000-8000-000000000004'
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : null,
      })
      if (String(input).endsWith('/v1/auth/identities')) {
        return Response.json({ identities: [{ channel: 'email', createdAt: 50, isPrimary: true }] })
      }
      if (String(input).endsWith('/link/request')) {
        return Response.json({
          challengeId,
          expiresAt: 100,
          resendAfterSeconds: 60,
          delivery: 'local-mock',
          channel: 'phone',
          debugCode: '123456',
        })
      }
      return Response.json({ linked: true, channel: 'phone' })
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    await expect(client.getAccountIdentities()).resolves.toEqual([
      { channel: 'email', createdAt: 50, isPrimary: true },
    ])
    const challenge = await client.requestIdentityLinkOtp('phone', '+8613800138000')
    await expect(client.verifyIdentityLinkOtp('phone', '+8613800138000', challenge.challengeId, '123456'))
      .resolves.toBeUndefined()

    expect(calls.map(({ url }) => url)).toEqual([
      'https://cloud.example.test/v1/auth/identities',
      'https://cloud.example.test/v1/auth/identities/link/request',
      'https://cloud.example.test/v1/auth/identities/link/verify',
    ])
    expect(calls[1].body).toEqual({ channel: 'phone', identifier: '+8613800138000' })
    expect(calls[2].body).toEqual({ channel: 'phone', identifier: '+8613800138000', challengeId, code: '123456' })
  })

  it('uses the current bearer token for session inspection and logout', async () => {
    const calls: Array<{ url: string; method: string; authorization: string | null }> = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        authorization: new Headers(init?.headers).get('authorization'),
      })
      return String(input).endsWith('/v1/auth/logout')
        ? new Response(null, { status: 204 })
        : Response.json({
            accountId: '00000000-0000-4000-8000-000000000002',
            deviceId: '00000000-0000-4000-8000-000000000003',
            expiresAt: 200,
            deviceName: 'Test device',
            platform: 'web',
          })
    }) as unknown as typeof fetch
    const client = clientWith(fetchImpl)

    const session = await client.getSession()
    await client.logout()

    expect(session.platform).toBe('web')
    expect(calls.map(({ url, method, authorization }) => [url, method, authorization])).toEqual([
      ['https://cloud.example.test/v1/auth/session', 'GET', 'Bearer test-session-token'],
      ['https://cloud.example.test/v1/auth/logout', 'POST', 'Bearer test-session-token'],
    ])
  })

  it('sends the current session token and the Worker upload contract', async () => {
    let requestInit: RequestInit | undefined
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestInit = init
      return Response.json({
        uploadId: snapshotId,
        archiveKind: 'snapshot',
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
      sourceEpoch: 1,
      baseRevision: 0,
      byteLength: bytes.byteLength,
      partSha256: [partSha256],
    })

    expect(session.uploadId).toBe(snapshotId)
    expect(new Headers(requestInit?.headers).get('authorization')).toBe('Bearer test-session-token')
    expect(new Headers(requestInit?.headers).has('cache-control')).toBe(false)
    expect(requestInit?.cache).toBe('no-store')
    expect(JSON.parse(String(requestInit?.body))).toEqual({
      slot: 'instant',
      sourceEpoch: 1,
      baseRevision: 0,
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
    expect(download).toMatchObject({ sourceEpoch: 2, revision: 7 })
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
