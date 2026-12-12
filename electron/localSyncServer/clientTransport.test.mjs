import { afterEach, describe, expect, it } from 'vitest'
import { Buffer } from 'node:buffer'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { createLocalSyncClientTransport, normalizeLocalOrigin, parseRootCertificate } = require('./clientTransport.cjs')
const { loadOrCreateTlsBundle } = require('./tlsCertificates.cjs')

let temporaryDirectory

afterEach(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
  temporaryDirectory = undefined
})

async function fixture() {
  temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-local-client-'))
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value, 'utf8'),
    decryptString: (value) => Buffer.from(value).toString('utf8'),
  }
  const bundle = await loadOrCreateTlsBundle({
    tlsDirectory: path.join(temporaryDirectory, 'server-tls'),
    addresses: ['192.168.1.20'],
    safeStorage,
  })
  const transport = createLocalSyncClientTransport({
    userDataPath: path.join(temporaryDirectory, 'user-data'),
    safeStorage,
    dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
    getWindow: () => null,
    platform: 'win32',
  })
  return { bundle, safeStorage, transport }
}

describe('Windows local sync client transport', () => {
  it('only accepts canonical private HTTPS origins with an explicit high port', () => {
    expect(normalizeLocalOrigin('https://192.168.1.20:48375/')).toBe('https://192.168.1.20:48375')
    for (const value of [
      'http://192.168.1.20:48375',
      'https://8.8.8.8:48375',
      'https://192.168.1.20',
      'https://user@192.168.1.20:48375',
      'https://192.168.001.20:48375',
    ]) expect(() => normalizeLocalOrigin(value)).toThrow()
  })

  it('stores a root certificate only after the displayed fingerprint is confirmed', async () => {
    const { bundle, transport } = await fixture()
    const origin = 'https://192.168.1.20:48375'
    const certificateBase64 = Buffer.from(bundle.rootCertificate).toString('base64')
    const fingerprint = parseRootCertificate(bundle.rootCertificate).fingerprint

    await expect(transport.trustRootCertificate({
      origin,
      certificateBase64,
      expectedFingerprint: '00'.repeat(32),
      fingerprintConfirmed: true,
    })).rejects.toThrow('LOCAL_SYNC_FINGERPRINT_MISMATCH')
    expect(await transport.getTrustedRoot(origin)).toEqual({ trusted: false })

    await transport.trustRootCertificate({
      origin,
      certificateBase64,
      expectedFingerprint: fingerprint.replace(/:/g, ''),
      fingerprintConfirmed: true,
    })
    expect(await transport.getTrustedRoot(origin)).toEqual({ trusted: true, fingerprint })

    await transport.clearTrustedRoot(origin)
    expect(await transport.getTrustedRoot(origin)).toEqual({ trusted: false })
  })

  it('rejects non-CA certificates and requests outside the trusted origin /v1 path', async () => {
    const { bundle, transport } = await fixture()
    expect(() => parseRootCertificate(Buffer.from(bundle.cert))).toThrow('LOCAL_SYNC_CERTIFICATE_NOT_CA')

    await expect(transport.openRequest({
      requestId: 'cb8f15e4-7835-4f6f-a48a-24e196ca1286',
      origin: 'https://192.168.1.20:48375',
      url: 'https://192.168.1.20:48375/outside',
      method: 'GET',
      headers: {},
      bodyLength: 0,
    })).rejects.toThrow('LOCAL_SYNC_URL_NOT_ALLOWED')
  })
})
