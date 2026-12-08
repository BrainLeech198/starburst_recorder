/**
 * Typed HTTP transport for the Cloud Sync Worker.
 *
 * This module deliberately knows nothing about the local database, login UI, or backup creation.
 * The caller supplies a short-lived session token and already-prepared ZIP parts. Downloaded bytes
 * are exposed only as a back-pressured stream whose 8 MiB parts are checked before being emitted.
 */

export const CLOUD_SYNC_PART_SIZE_BYTES = 8 * 1024 * 1024

export type RecoverySlot =
  | 'instant'
  | 'manual'
  | 'scheduled-today-00'
  | 'scheduled-today-12'
  | 'scheduled-yesterday-12'
  | 'scheduled-two-days-12'
  | 'scheduled-three-days-12'

export interface SnapshotSummary {
  snapshotId: string
  slot: RecoverySlot
  byteLength: number
  manifestSha256: string
  sourceEpoch: number
  revision: number
  createdAt: number
  completedAt: number
}

export interface TrashedSnapshotSummary extends SnapshotSummary {
  trashedAt: number
  expiresAt: number
}

export interface CloudDevice {
  deviceId: string
  deviceName: string
  platform: 'web' | 'android' | 'desktop' | 'unknown'
  firstSeenAt: number
  lastSeenAt: number
  revokedAt: number | null
  isPrimary: boolean
}

export interface CloudDeviceState {
  primaryDeviceId: string | null
  sourceEpoch: number
  revision: number
  devices: CloudDevice[]
}

export interface SnapshotManifest extends SnapshotSummary {
  partSize: number
  partCount: number
  partSha256: string[]
  etag: string
}

export interface UploadRequest {
  archiveKind?: 'snapshot' | 'changes'
  slot: RecoverySlot
  sourceEpoch: number
  baseRevision: number
  byteLength: number
  partSha256: string[]
}

export interface UploadSession {
  uploadId: string
  archiveKind?: 'snapshot' | 'changes'
  slot: RecoverySlot
  byteLength: number
  partSize: number
  partCount: number
  manifestSha256: string
  expiresAt: number
}

export interface CompletedUpload {
  snapshotId: string
  archiveKind?: 'snapshot' | 'changes'
  slot: RecoverySlot
  byteLength: number
  manifestSha256: string
  revision: number
  etag: string
  completedAt: number
  alreadyCompleted?: boolean
}

export interface UploadState {
  uploadId: string
  archiveKind?: 'snapshot' | 'changes'
  slot: RecoverySlot
  status: 'starting' | 'uploading' | 'finalizing' | 'completed' | 'aborting' | 'aborted' | 'failed'
  byteLength: number
  partSize: number
  partCount: number
  expiresAt: number
}

export interface UploadedPart {
  uploadId: string
  partNumber: number
  etag: string
  alreadyUploaded?: boolean
}

export interface VerifiedSnapshotDownload {
  snapshotId: string
  byteLength: number
  manifestSha256: string
  etag: string
  sourceEpoch: number
  revision: number
  /** Each emitted chunk is a verified archive part; await stream completion before restoring it. */
  body: ReadableStream<Uint8Array>
}

export interface CloudChangeBatchIndex {
  revision: number
  uploadId: string
  sourceEpoch: number
  baseRevision: number
  createdAt: number
}

export interface CloudChangeBatchPage {
  sourceEpoch: number
  revision: number
  afterRevision: number
  nextRevision: number
  hasMore: boolean
  batches: CloudChangeBatchIndex[]
}

export interface CloudRecoveryPointSummary {
  recoveryPointId: string
  kind: 'instant' | 'scheduled'
  scheduledAt?: number
  sourceEpoch: number
  baseRevision: number
  revision: number
  capturedAt: number
}

export interface CloudRecoveryPointManifest extends CloudRecoveryPointSummary {
  baseline: {
    snapshotId: string
    sourceEpoch: number
    revision: number
    byteLength: number
    manifestSha256: string
    completedAt: number
  }
}

export interface CloudRecoveryPointBatchPage {
  recoveryPointId: string
  sourceEpoch: number
  baseRevision: number
  revision: number
  afterRevision: number
  nextRevision: number
  hasMore: boolean
  batches: CloudChangeBatchIndex[]
}

export interface CloudSyncClientOptions {
  /** HTTPS Worker origin. Plain HTTP is accepted only for loopback development URLs. */
  baseUrl: string
  /** Supplies the current session token; this client never persists credentials. */
  getAccessToken: () => string | null | undefined | Promise<string | null | undefined>
  /** Enables the one-time pairing endpoint only for a private IPv4 HTTPS origin with an explicit port. */
  localPairingEnabled?: boolean
  fetchImpl?: typeof fetch
}

export type CloudSyncPlatform = 'web' | 'android' | 'desktop' | 'unknown'
export type CloudSyncIdentityChannel = 'email' | 'phone'

export interface CloudSyncIdentitySummary {
  channel: CloudSyncIdentityChannel
  createdAt: number
  isPrimary: boolean
}

export interface OtpChallenge {
  challengeId: string
  expiresAt: number
  resendAfterSeconds: number
  delivery: 'local-mock' | 'email'
  channel: CloudSyncIdentityChannel
  /** Present only when the local Worker is explicitly configured for OTP debugging. */
  debugCode?: string
}

export interface CloudSyncDeviceIdentity {
  deviceId: string
  deviceName: string
  platform: CloudSyncPlatform
}

export interface CloudSyncLogin {
  accountId: string
  deviceId: string
  accessToken: string
  expiresAt: number
  deviceName: string
  platform: CloudSyncPlatform
}

export interface CloudSyncSession {
  accountId: string
  deviceId: string
  expiresAt: number | null
  deviceName: string
  platform: CloudSyncPlatform | 'local'
}

export class CloudSyncClientError extends Error {
  constructor(
    readonly code: string,
    readonly status?: number,
  ) {
    super(code)
    this.name = 'CloudSyncClientError'
  }
}

const SHA256_PATTERN = /^[a-f0-9]{64}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const RECOVERY_SLOTS = new Set<RecoverySlot>([
  'instant',
  'manual',
  'scheduled-today-00',
  'scheduled-today-12',
  'scheduled-yesterday-12',
  'scheduled-two-days-12',
  'scheduled-three-days-12',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isSlot(value: unknown): value is RecoverySlot {
  return typeof value === 'string' && RECOVERY_SLOTS.has(value as RecoverySlot)
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0
}

function normalizeIdentity(channel: CloudSyncIdentityChannel, identifier: string): string | null {
  if (channel === 'phone') {
    const phone = identifier.trim()
    return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null
  }
  const email = identifier.trim().toLowerCase()
  if (email.length === 0 || email.length > 254) return null
  const separator = email.lastIndexOf('@')
  if (separator <= 0 || separator !== email.indexOf('@')) return null
  const local = email.slice(0, separator)
  const domain = email.slice(separator + 1)
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) || !domain.includes('.') || domain.length > 253) return null
  if (domain.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return null
  return email
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

function validateBaseUrl(value: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new CloudSyncClientError('invalid_base_url')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== '')
  ) {
    throw new CloudSyncClientError('insecure_base_url')
  }
  return url.origin
}

export function normalizeLocalPairingServiceOrigin(value: string) {
  const match = /^https:\/\/((?:\d{1,3}\.){3}\d{1,3}):(\d{1,5})\/?$/i.exec(value)
  if (!match) throw new CloudSyncClientError('insecure_local_pairing_url')

  const address = match[1]
  const addressParts = address.split('.')
  const octets = addressParts.map(Number)
  const port = Number(match[2])
  const canonicalIpv4 = octets.every((octet, index) =>
    Number.isInteger(octet) && octet >= 0 && octet <= 255 && String(octet) === addressParts[index],
  )
  const privateIpv4 =
    (octets[0] === 10) ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  if (!canonicalIpv4 || !privateIpv4 || port < 1024 || port > 65535) {
    throw new CloudSyncClientError('insecure_local_pairing_url')
  }

  return validateBaseUrl(value)
}

/** Normalized service identity used to keep credentials scoped to one HTTPS origin. */
export function normalizeCloudSyncServiceOrigin(value: string): string {
  return validateBaseUrl(value)
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('')
}

async function verifyManifest(manifest: SnapshotManifest) {
  const manifestJson = JSON.stringify({
    version: 1,
    byteLength: manifest.byteLength,
    partSize: manifest.partSize,
    partHashes: manifest.partSha256,
  })
  if ((await sha256Hex(new TextEncoder().encode(manifestJson))) !== manifest.manifestSha256) {
    throw new CloudSyncClientError('manifest_checksum_mismatch')
  }
}

function parseSummary(value: unknown): SnapshotSummary {
  if (
    !isRecord(value) ||
    typeof value.snapshotId !== 'string' ||
    !value.snapshotId ||
    !isSlot(value.slot) ||
    !isPositiveInteger(value.byteLength) ||
    typeof value.manifestSha256 !== 'string' ||
    !SHA256_PATTERN.test(value.manifestSha256) ||
    !isPositiveInteger(value.sourceEpoch) ||
    !isNonNegativeInteger(value.revision) ||
    !isNonNegativeInteger(value.createdAt) ||
    !isNonNegativeInteger(value.completedAt)
  ) {
    throw new CloudSyncClientError('invalid_snapshot_response')
  }
  return value as unknown as SnapshotSummary
}

function parseManifest(value: unknown): SnapshotManifest {
  const summary = parseSummary(value)
  if (
    !isRecord(value) ||
    !isPositiveInteger(value.partSize) ||
    value.partSize > CLOUD_SYNC_PART_SIZE_BYTES ||
    !isPositiveInteger(value.partCount) ||
    !Array.isArray(value.partSha256) ||
    value.partSha256.length !== value.partCount ||
    !value.partSha256.every((hash) => typeof hash === 'string' && SHA256_PATTERN.test(hash)) ||
    Math.ceil(summary.byteLength / value.partSize) !== value.partCount ||
    typeof value.etag !== 'string' ||
    value.etag.length === 0
  ) {
    throw new CloudSyncClientError('invalid_manifest_response')
  }
  return value as unknown as SnapshotManifest
}

function verifiedParts(body: ReadableStream<Uint8Array>, manifest: SnapshotManifest) {
  const reader = body.getReader()
  let partIndex = 0
  let carry = new Uint8Array(new ArrayBuffer(0))
  let ended = false

  async function nextNonEmptyChunk(): Promise<Uint8Array<ArrayBuffer> | null> {
    while (!ended) {
      const next = await reader.read()
      if (next.done) {
        ended = true
        return null
      }
      if (next.value.byteLength > 0) return next.value as Uint8Array<ArrayBuffer>
    }
    return null
  }

  async function readPart(byteLength: number) {
    const part = new Uint8Array(new ArrayBuffer(byteLength))
    let offset = 0
    if (carry.byteLength > 0) {
      const count = Math.min(carry.byteLength, byteLength)
      part.set(carry.subarray(0, count), 0)
      offset = count
      carry = carry.subarray(count)
    }

    while (offset < byteLength) {
      const chunk = await nextNonEmptyChunk()
      if (!chunk) throw new CloudSyncClientError('download_truncated')
      const count = Math.min(chunk.byteLength, byteLength - offset)
      part.set(chunk.subarray(0, count), offset)
      offset += count
      if (count < chunk.byteLength) carry = chunk.subarray(count)
    }
    return part
  }

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (partIndex >= manifest.partCount) {
          controller.close()
          return
        }
        const byteLength = Math.min(
          manifest.partSize,
          manifest.byteLength - partIndex * manifest.partSize,
        )
        const part = await readPart(byteLength)
        if ((await sha256Hex(part)) !== manifest.partSha256[partIndex]) {
          throw new CloudSyncClientError('download_part_checksum_mismatch')
        }
        partIndex += 1

        if (partIndex === manifest.partCount) {
          if (carry.byteLength > 0 || (await nextNonEmptyChunk()) !== null) {
            throw new CloudSyncClientError('download_length_mismatch')
          }
          controller.enqueue(part)
          controller.close()
          reader.releaseLock()
          return
        }
        controller.enqueue(part)
      } catch (error) {
        try {
          await reader.cancel(error)
        } catch {
          // Preserve the integrity error as the stream result.
        }
        try {
          reader.releaseLock()
        } catch {
          // The reader may already be released by the underlying stream.
        }
        controller.error(
          error instanceof CloudSyncClientError ? error : new CloudSyncClientError('download_read_failed'),
        )
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason)
      } finally {
        reader.releaseLock()
      }
    },
  })
}

export function createCloudSyncClient(options: CloudSyncClientOptions) {
  const baseUrl = validateBaseUrl(options.baseUrl)
  if (options.localPairingEnabled) normalizeLocalPairingServiceOrigin(options.baseUrl)
  const fetchImpl = options.fetchImpl ?? fetch

  async function request(path: string, init: RequestInit = {}, requiresSession = true) {
    const headers = new Headers(init.headers)
    if (requiresSession) {
      const token = await options.getAccessToken()
      if (typeof token !== 'string' || !token.trim() || /[\r\n]/.test(token)) {
        throw new CloudSyncClientError('not_authenticated')
      }
      headers.set('authorization', `Bearer ${token.trim()}`)
    } else {
      // Phone/code requests are public endpoints and must not leak an old session token.
      headers.delete('authorization')
    }
    let response: Response
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        ...init,
        headers,
        cache: 'no-store',
        credentials: 'omit',
      })
    } catch {
      throw new CloudSyncClientError('network_unavailable')
    }
    return response
  }

  async function readJson(response: Response) {
    try {
      return await response.json() as unknown
    } catch {
      throw new CloudSyncClientError('invalid_json_response', response.status)
    }
  }

  async function requireOk(response: Response) {
    if (response.ok) return
    let code = `http_${response.status}`
    try {
      const value: unknown = await response.json()
      if (isRecord(value) && isRecord(value.error) && typeof value.error.code === 'string') {
        code = value.error.code
      }
    } catch {
      // The status is still useful when a proxy returns a non-JSON response.
    }
    throw new CloudSyncClientError(code, response.status)
  }

  function idPath(id: string, suffix = '') {
    if (typeof id !== 'string' || id.length === 0) throw new CloudSyncClientError('invalid_id')
    return `${encodeURIComponent(id)}${suffix}`
  }

  async function requestOtp(channel: CloudSyncIdentityChannel, identifier: string): Promise<OtpChallenge> {
    if (typeof identifier !== 'string') throw new CloudSyncClientError('invalid_otp_identity')
    const normalizedIdentity = normalizeIdentity(channel, identifier)
    if (!normalizedIdentity) throw new CloudSyncClientError('invalid_otp_identity')
    const response = await request('/v1/auth/otp/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel, identifier: normalizedIdentity }),
    }, false)
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      typeof value.challengeId !== 'string' ||
      !UUID_PATTERN.test(value.challengeId) ||
      !isPositiveInteger(value.expiresAt) ||
      !isPositiveInteger(value.resendAfterSeconds) ||
      value.channel !== channel ||
      !['local-mock', 'email'].includes(value.delivery as string) ||
      (value.debugCode !== undefined && (typeof value.debugCode !== 'string' || !/^\d{6}$/.test(value.debugCode)))
    ) {
      throw new CloudSyncClientError('invalid_otp_challenge_response')
    }
    return value as unknown as OtpChallenge
  }

  async function verifyOtp(
    channel: CloudSyncIdentityChannel,
    identifier: string,
    challengeId: string,
    code: string,
    device: CloudSyncDeviceIdentity,
  ): Promise<CloudSyncLogin> {
    const normalizedIdentity = typeof identifier === 'string' ? normalizeIdentity(channel, identifier) : null
    if (
      !normalizedIdentity ||
      !UUID_PATTERN.test(challengeId) ||
      !/^\d{6}$/.test(code) ||
      !UUID_PATTERN.test(device.deviceId) ||
      typeof device.deviceName !== 'string' ||
      !['web', 'android', 'desktop', 'unknown'].includes(device.platform)
    ) {
      throw new CloudSyncClientError('invalid_otp_request')
    }
    const response = await request('/v1/auth/otp/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel, identifier: normalizedIdentity, challengeId, code, ...device }),
    }, false)
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      typeof value.accountId !== 'string' ||
      !UUID_PATTERN.test(value.accountId) ||
      value.deviceId !== device.deviceId ||
      typeof value.accessToken !== 'string' ||
      value.accessToken.length < 32 ||
      !isPositiveInteger(value.expiresAt) ||
      typeof value.deviceName !== 'string' ||
      !['web', 'android', 'desktop', 'unknown'].includes(value.platform as string)
    ) {
      throw new CloudSyncClientError('invalid_otp_login_response')
    }
    return value as unknown as CloudSyncLogin
  }

  async function verifyLocalPairing(
    pairingCode: string,
    device: CloudSyncDeviceIdentity,
  ): Promise<CloudSyncLogin> {
    if (!options.localPairingEnabled) throw new CloudSyncClientError('local_pairing_disabled')
    if (
      typeof pairingCode !== 'string' ||
      !/^\d{8}$/.test(pairingCode) ||
      !UUID_PATTERN.test(device.deviceId) ||
      typeof device.deviceName !== 'string' ||
      !['web', 'android', 'desktop', 'unknown'].includes(device.platform)
    ) {
      throw new CloudSyncClientError('invalid_local_pairing_request')
    }
    const response = await request('/v1/local/pair', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pairingCode, ...device }),
    }, false)
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      typeof value.accountId !== 'string' ||
      !UUID_PATTERN.test(value.accountId) ||
      value.deviceId !== device.deviceId ||
      typeof value.accessToken !== 'string' ||
      value.accessToken.length < 32 ||
      !isPositiveInteger(value.expiresAt) ||
      typeof value.deviceName !== 'string' ||
      !['web', 'android', 'desktop', 'unknown'].includes(value.platform as string)
    ) {
      throw new CloudSyncClientError('invalid_local_pairing_response')
    }
    return value as unknown as CloudSyncLogin
  }

  async function getAccountIdentities(): Promise<CloudSyncIdentitySummary[]> {
    const response = await request('/v1/auth/identities')
    await requireOk(response)
    const value = await readJson(response)
    if (!isRecord(value) || !Array.isArray(value.identities)) {
      throw new CloudSyncClientError('invalid_identity_list_response')
    }
    return value.identities.map((identity): CloudSyncIdentitySummary => {
      if (
        !isRecord(identity) ||
        !['email', 'phone'].includes(identity.channel as string) ||
        !isPositiveInteger(identity.createdAt) ||
        typeof identity.isPrimary !== 'boolean'
      ) {
        throw new CloudSyncClientError('invalid_identity_list_response')
      }
      return identity as unknown as CloudSyncIdentitySummary
    })
  }

  async function requestIdentityLinkOtp(
    channel: CloudSyncIdentityChannel,
    identifier: string,
  ): Promise<OtpChallenge> {
    if (typeof identifier !== 'string') throw new CloudSyncClientError('invalid_otp_identity')
    const normalizedIdentity = normalizeIdentity(channel, identifier)
    if (!normalizedIdentity) throw new CloudSyncClientError('invalid_otp_identity')
    const response = await request('/v1/auth/identities/link/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel, identifier: normalizedIdentity }),
    })
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      typeof value.challengeId !== 'string' ||
      !UUID_PATTERN.test(value.challengeId) ||
      !isPositiveInteger(value.expiresAt) ||
      !isPositiveInteger(value.resendAfterSeconds) ||
      value.channel !== channel ||
      !['local-mock', 'email'].includes(value.delivery as string) ||
      (value.debugCode !== undefined && (typeof value.debugCode !== 'string' || !/^\d{6}$/.test(value.debugCode)))
    ) {
      throw new CloudSyncClientError('invalid_otp_challenge_response')
    }
    return value as unknown as OtpChallenge
  }

  async function verifyIdentityLinkOtp(
    channel: CloudSyncIdentityChannel,
    identifier: string,
    challengeId: string,
    code: string,
  ): Promise<void> {
    const normalizedIdentity = typeof identifier === 'string' ? normalizeIdentity(channel, identifier) : null
    if (!normalizedIdentity || !UUID_PATTERN.test(challengeId) || !/^\d{6}$/.test(code)) {
      throw new CloudSyncClientError('invalid_otp_request')
    }
    const response = await request('/v1/auth/identities/link/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel, identifier: normalizedIdentity, challengeId, code }),
    })
    await requireOk(response)
    const value = await readJson(response)
    if (!isRecord(value) || value.linked !== true || value.channel !== channel) {
      throw new CloudSyncClientError('invalid_identity_link_response')
    }
  }

  async function getSession(): Promise<CloudSyncSession> {
    const response = await request('/v1/auth/session')
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      typeof value.accountId !== 'string' ||
      typeof value.deviceId !== 'string' ||
      (value.expiresAt !== null && !isPositiveInteger(value.expiresAt)) ||
      typeof value.deviceName !== 'string' ||
      !['web', 'android', 'desktop', 'unknown', 'local'].includes(value.platform as string)
    ) {
      throw new CloudSyncClientError('invalid_session_response')
    }
    return value as unknown as CloudSyncSession
  }

  async function logout(): Promise<void> {
    const response = await request('/v1/auth/logout', { method: 'POST' })
    await requireOk(response)
    if (response.status !== 204) throw new CloudSyncClientError('invalid_logout_response', response.status)
  }

  async function listSnapshots(): Promise<SnapshotSummary[]> {
    const response = await request('/v1/snapshots')
    await requireOk(response)
    const value = await readJson(response)
    if (!isRecord(value) || !Array.isArray(value.snapshots)) {
      throw new CloudSyncClientError('invalid_snapshot_list_response')
    }
    return value.snapshots.map(parseSummary)
  }

  async function getSnapshotManifestAt(path: string, snapshotId: string): Promise<SnapshotManifest> {
    const response = await request(path)
    await requireOk(response)
    const manifest = parseManifest(await readJson(response))
    if (manifest.snapshotId !== snapshotId) throw new CloudSyncClientError('snapshot_id_mismatch')
    await verifyManifest(manifest)
    return manifest
  }

  async function getSnapshotManifest(snapshotId: string): Promise<SnapshotManifest> {
    return getSnapshotManifestAt(`/v1/snapshots/${idPath(snapshotId)}`, snapshotId)
  }

  async function downloadSnapshotAt(
    snapshotId: string,
    getManifest: (id: string) => Promise<SnapshotManifest>,
    path: string,
  ): Promise<VerifiedSnapshotDownload> {
    const manifest = await getManifest(snapshotId)
    const response = await request(path)
    await requireOk(response)

    const contentLength = Number(response.headers.get('content-length'))
    if (
      !response.body ||
      !Number.isSafeInteger(contentLength) ||
      contentLength !== manifest.byteLength ||
      response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/zip' ||
      response.headers.get('x-snapshot-id') !== manifest.snapshotId ||
      response.headers.get('x-manifest-sha256') !== manifest.manifestSha256 ||
      response.headers.get('etag') !== manifest.etag
    ) {
      await response.body?.cancel()
      throw new CloudSyncClientError('download_metadata_mismatch', response.status)
    }

    return {
      snapshotId: manifest.snapshotId,
      byteLength: manifest.byteLength,
      manifestSha256: manifest.manifestSha256,
      etag: manifest.etag,
      sourceEpoch: manifest.sourceEpoch,
      revision: manifest.revision,
      body: verifiedParts(response.body, manifest),
    }
  }

  async function downloadSnapshot(snapshotId: string): Promise<VerifiedSnapshotDownload> {
    const id = idPath(snapshotId)
    return downloadSnapshotAt(snapshotId, getSnapshotManifest, `/v1/snapshots/${id}/download`)
  }

  async function listChangeBatches(afterRevision: number): Promise<CloudChangeBatchPage> {
    if (!isNonNegativeInteger(afterRevision)) throw new CloudSyncClientError('invalid_revision')
    const response = await request(`/v1/sync/batches?afterRevision=${afterRevision}`)
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) || !isPositiveInteger(value.sourceEpoch) ||
      !isNonNegativeInteger(value.revision) || value.afterRevision !== afterRevision ||
      !isNonNegativeInteger(value.nextRevision) || typeof value.hasMore !== 'boolean' ||
      !Array.isArray(value.batches)
    ) throw new CloudSyncClientError('invalid_change_batch_page')

    let expectedRevision = afterRevision
    for (const item of value.batches) {
      if (
        !isRecord(item) || !isPositiveInteger(item.revision) || item.revision !== expectedRevision + 1 ||
        typeof item.uploadId !== 'string' ||
        !isPositiveInteger(item.sourceEpoch) ||
        item.baseRevision !== expectedRevision || !isNonNegativeInteger(item.createdAt)
      ) throw new CloudSyncClientError('invalid_change_batch_chain')
      expectedRevision = item.revision
    }
    if (expectedRevision !== value.nextRevision || (!value.hasMore && expectedRevision !== value.revision)) {
      throw new CloudSyncClientError('invalid_change_batch_cursor')
    }
    return value as unknown as CloudChangeBatchPage
  }

  async function listRecoveryPoints(): Promise<CloudRecoveryPointSummary[]> {
    const response = await request('/v1/recovery-points')
    await requireOk(response)
    const value = await readJson(response)
    if (!isRecord(value) || !Array.isArray(value.points)) {
      throw new CloudSyncClientError('invalid_recovery_point_list_response')
    }
    return value.points.map((point): CloudRecoveryPointSummary => {
      if (
        !isRecord(point) || typeof point.recoveryPointId !== 'string' || !UUID_PATTERN.test(point.recoveryPointId) ||
        !['instant', 'scheduled'].includes(point.kind as string) ||
        (point.kind === 'scheduled' && !isNonNegativeInteger(point.scheduledAt)) ||
        (point.kind === 'instant' && point.scheduledAt !== undefined) ||
        !isPositiveInteger(point.sourceEpoch) || !isNonNegativeInteger(point.baseRevision) ||
        !isNonNegativeInteger(point.revision) || point.revision < point.baseRevision ||
        !isNonNegativeInteger(point.capturedAt)
      ) throw new CloudSyncClientError('invalid_recovery_point_response')
      return point as unknown as CloudRecoveryPointSummary
    })
  }

  async function getRecoveryPointManifest(recoveryPointId: string): Promise<CloudRecoveryPointManifest> {
    if (!UUID_PATTERN.test(recoveryPointId)) throw new CloudSyncClientError('invalid_id')
    const response = await request(`/v1/recovery-points/${idPath(recoveryPointId)}`)
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) || value.recoveryPointId !== recoveryPointId ||
      !UUID_PATTERN.test(recoveryPointId) || !['instant', 'scheduled'].includes(value.kind as string) ||
      (value.kind === 'scheduled' && !isNonNegativeInteger(value.scheduledAt)) ||
      (value.kind === 'instant' && value.scheduledAt !== undefined) ||
      !isPositiveInteger(value.sourceEpoch) || !isNonNegativeInteger(value.baseRevision) ||
      !isNonNegativeInteger(value.revision) || value.revision < value.baseRevision ||
      !isNonNegativeInteger(value.capturedAt) || !isRecord(value.baseline) ||
      typeof value.baseline.snapshotId !== 'string' || !UUID_PATTERN.test(value.baseline.snapshotId) ||
      value.baseline.sourceEpoch !== value.sourceEpoch || value.baseline.revision !== value.baseRevision ||
      !isPositiveInteger(value.baseline.byteLength) || typeof value.baseline.manifestSha256 !== 'string' ||
      !SHA256_PATTERN.test(value.baseline.manifestSha256) || !isNonNegativeInteger(value.baseline.completedAt)
    ) throw new CloudSyncClientError('invalid_recovery_point_manifest')
    return value as unknown as CloudRecoveryPointManifest
  }

  async function listRecoveryPointBatches(
    recoveryPointId: string,
    afterRevision: number,
  ): Promise<CloudRecoveryPointBatchPage> {
    if (!isNonNegativeInteger(afterRevision)) throw new CloudSyncClientError('invalid_revision')
    if (!UUID_PATTERN.test(recoveryPointId)) throw new CloudSyncClientError('invalid_id')
    const response = await request(`/v1/recovery-points/${idPath(recoveryPointId)}/batches?afterRevision=${afterRevision}`)
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) || value.recoveryPointId !== recoveryPointId ||
      !UUID_PATTERN.test(recoveryPointId) || !isPositiveInteger(value.sourceEpoch) ||
      !isNonNegativeInteger(value.baseRevision) || !isNonNegativeInteger(value.revision) ||
      value.revision < value.baseRevision || value.afterRevision !== afterRevision ||
      !isNonNegativeInteger(value.nextRevision) || typeof value.hasMore !== 'boolean' ||
      !Array.isArray(value.batches)
    ) throw new CloudSyncClientError('invalid_recovery_point_batch_page')

    let expectedRevision = afterRevision
    for (const item of value.batches) {
      if (
        !isRecord(item) || !isPositiveInteger(item.revision) || item.revision !== expectedRevision + 1 ||
        typeof item.uploadId !== 'string' || !UUID_PATTERN.test(item.uploadId) ||
        item.sourceEpoch !== value.sourceEpoch || item.baseRevision !== expectedRevision ||
        !isNonNegativeInteger(item.createdAt)
      ) throw new CloudSyncClientError('invalid_recovery_point_batch_chain')
      expectedRevision = item.revision
    }
    if (
      afterRevision < value.baseRevision || afterRevision > value.revision ||
      expectedRevision !== value.nextRevision || value.nextRevision > value.revision ||
      (value.hasMore ? expectedRevision >= value.revision : expectedRevision !== value.revision)
    ) throw new CloudSyncClientError('invalid_recovery_point_batch_cursor')
    return value as unknown as CloudRecoveryPointBatchPage
  }

  async function getChangeBatchManifest(uploadId: string): Promise<SnapshotManifest> {
    return getSnapshotManifestAt(`/v1/sync/batches/${idPath(uploadId)}`, uploadId)
  }

  async function downloadChangeBatch(uploadId: string): Promise<VerifiedSnapshotDownload> {
    const id = idPath(uploadId)
    return downloadSnapshotAt(
      uploadId,
      getChangeBatchManifest,
      `/v1/sync/batches/${id}/download`,
    )
  }

  async function listTrashSnapshots(): Promise<TrashedSnapshotSummary[]> {
    const response = await request('/v1/snapshots/trash')
    await requireOk(response)
    const value = await readJson(response)
    if (!isRecord(value) || !Array.isArray(value.snapshots)) {
      throw new CloudSyncClientError('invalid_trash_list_response')
    }
    return value.snapshots.map((item) => {
      const summary = parseSummary(item)
      if (!isRecord(item) || !isPositiveInteger(item.trashedAt) || !isPositiveInteger(item.expiresAt)) {
        throw new CloudSyncClientError('invalid_trashed_snapshot_response')
      }
      return { ...summary, trashedAt: item.trashedAt, expiresAt: item.expiresAt }
    })
  }

  async function getTrashedSnapshotManifest(snapshotId: string): Promise<SnapshotManifest> {
    return getSnapshotManifestAt(`/v1/snapshots/trash/${idPath(snapshotId)}`, snapshotId)
  }

  async function downloadTrashedSnapshot(snapshotId: string): Promise<VerifiedSnapshotDownload> {
    const id = idPath(snapshotId)
    return downloadSnapshotAt(
      snapshotId,
      getTrashedSnapshotManifest,
      `/v1/snapshots/trash/${id}/download`,
    )
  }

  async function createUpload(input: UploadRequest): Promise<UploadSession> {
    if (
      !isSlot(input.slot) ||
      !isPositiveInteger(input.sourceEpoch) ||
      !Number.isSafeInteger(input.baseRevision) || input.baseRevision < 0 ||
      !isPositiveInteger(input.byteLength) ||
      !Array.isArray(input.partSha256) ||
      input.partSha256.length !== Math.ceil(input.byteLength / CLOUD_SYNC_PART_SIZE_BYTES) ||
      !input.partSha256.every((hash) => typeof hash === 'string' && SHA256_PATTERN.test(hash))
    ) {
      throw new CloudSyncClientError('invalid_upload_request')
    }
    const archiveKind = input.archiveKind ?? 'snapshot'
    const response = await request(archiveKind === 'changes' ? '/v1/sync/batches/uploads' : '/v1/uploads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      typeof value.uploadId !== 'string' ||
      value.archiveKind !== archiveKind ||
      value.slot !== input.slot ||
      value.byteLength !== input.byteLength ||
      value.partSize !== CLOUD_SYNC_PART_SIZE_BYTES ||
      value.partCount !== input.partSha256.length ||
      typeof value.manifestSha256 !== 'string' ||
      !SHA256_PATTERN.test(value.manifestSha256) ||
      !isPositiveInteger(value.expiresAt)
    ) {
      throw new CloudSyncClientError('invalid_upload_response')
    }
    return value as unknown as UploadSession
  }

  async function getDevices(): Promise<CloudDeviceState> {
    const response = await request('/v1/devices')
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      !(typeof value.primaryDeviceId === 'string' || value.primaryDeviceId === null) ||
      !isPositiveInteger(value.sourceEpoch) ||
      typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      !Array.isArray(value.devices)
    ) throw new CloudSyncClientError('invalid_device_state')
    return value as unknown as CloudDeviceState
  }

  async function becomePrimary(expected: { sourceEpoch: number; revision: number }): Promise<CloudDeviceState> {
    if (!isPositiveInteger(expected.sourceEpoch) || !Number.isSafeInteger(expected.revision) || expected.revision < 0) {
      throw new CloudSyncClientError('invalid_source_state')
    }
    const response = await request('/v1/devices/primary', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedSourceEpoch: expected.sourceEpoch, expectedRevision: expected.revision }),
    })
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      !(typeof value.primaryDeviceId === 'string' || value.primaryDeviceId === null) ||
      !isPositiveInteger(value.sourceEpoch) ||
      typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      !Array.isArray(value.devices)
    ) throw new CloudSyncClientError('invalid_device_state')
    return value as unknown as CloudDeviceState
  }

  async function revokeDevice(deviceId: string): Promise<CloudDeviceState> {
    const response = await request(`/v1/devices/${idPath(deviceId)}/revoke`, { method: 'POST' })
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      !(typeof value.primaryDeviceId === 'string' || value.primaryDeviceId === null) ||
      !isPositiveInteger(value.sourceEpoch) ||
      typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      !Array.isArray(value.devices)
    ) throw new CloudSyncClientError('invalid_device_state')
    return value as unknown as CloudDeviceState
  }

  async function uploadPart(uploadId: string, partNumber: number, bytes: Uint8Array): Promise<UploadedPart> {
    if (
      !Number.isSafeInteger(partNumber) ||
      partNumber < 1 ||
      bytes.byteLength === 0 ||
      bytes.byteLength > CLOUD_SYNC_PART_SIZE_BYTES
    ) {
      throw new CloudSyncClientError('invalid_upload_part')
    }
    const ownedBytes = new Uint8Array(new ArrayBuffer(bytes.byteLength))
    ownedBytes.set(bytes)
    const digest = await sha256Hex(ownedBytes)
    const response = await request(`/v1/uploads/${idPath(uploadId)}/parts/${partNumber}`, {
      method: 'PUT',
      headers: { 'x-chunk-sha256': digest },
      body: ownedBytes,
    })
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      value.uploadId !== uploadId ||
      value.partNumber !== partNumber ||
      typeof value.etag !== 'string' ||
      value.etag.length === 0
    ) {
      throw new CloudSyncClientError('invalid_upload_part_response')
    }
    return value as unknown as UploadedPart
  }

  async function getUpload(uploadId: string): Promise<UploadState> {
    const response = await request(`/v1/uploads/${idPath(uploadId)}`)
    await requireOk(response)
    const value = await readJson(response)
    const statuses = new Set(['starting', 'uploading', 'finalizing', 'completed', 'aborting', 'aborted', 'failed'])
    if (
      !isRecord(value) ||
      value.uploadId !== uploadId ||
      !isSlot(value.slot) ||
      typeof value.status !== 'string' ||
      !statuses.has(value.status) ||
      !isPositiveInteger(value.byteLength) ||
      !isPositiveInteger(value.partSize) ||
      !isPositiveInteger(value.partCount) ||
      !isNonNegativeInteger(value.expiresAt)
    ) {
      throw new CloudSyncClientError('invalid_upload_state_response')
    }
    return value as unknown as UploadState
  }

  async function completeUpload(uploadId: string): Promise<CompletedUpload> {
    const response = await request(`/v1/uploads/${idPath(uploadId)}/complete`, { method: 'POST' })
    await requireOk(response)
    const value = await readJson(response)
    if (
      !isRecord(value) ||
      value.snapshotId !== uploadId ||
      !isSlot(value.slot) ||
      !isPositiveInteger(value.byteLength) ||
      typeof value.manifestSha256 !== 'string' ||
      !SHA256_PATTERN.test(value.manifestSha256) ||
      !isPositiveInteger(value.revision) ||
      typeof value.etag !== 'string' ||
      !isNonNegativeInteger(value.completedAt)
    ) {
      throw new CloudSyncClientError('invalid_completed_upload_response')
    }
    return value as unknown as CompletedUpload
  }

  async function cancelUpload(uploadId: string): Promise<void> {
    const response = await request(`/v1/uploads/${idPath(uploadId)}`, { method: 'DELETE' })
    await requireOk(response)
    if (response.status !== 204) throw new CloudSyncClientError('invalid_cancel_response', response.status)
  }

  return {
    requestOtp,
    verifyOtp,
    verifyLocalPairing,
    getAccountIdentities,
    requestIdentityLinkOtp,
    verifyIdentityLinkOtp,
    getSession,
    logout,
    listSnapshots,
    listTrashSnapshots,
    getSnapshotManifest,
    getTrashedSnapshotManifest,
    downloadSnapshot,
    downloadTrashedSnapshot,
    listChangeBatches,
    listRecoveryPoints,
    getRecoveryPointManifest,
    listRecoveryPointBatches,
    getChangeBatchManifest,
    downloadChangeBatch,
    createUpload,
    getDevices,
    becomePrimary,
    revokeDevice,
    uploadPart,
    getUpload,
    completeUpload,
    cancelUpload,
  }
}
