import { createRequire } from 'node:module'
import { Buffer } from 'node:buffer'
import { createHash, X509Certificate } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { isPrivateIpv4, loadOrCreateTlsBundle, normalizeAddresses } = require('./tlsCertificates.cjs')

let temporaryDirectory

afterEach(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
  temporaryDirectory = undefined
})

function testSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString(value) {
      return Buffer.from(Buffer.from(value, 'utf8').reverse())
    },
    decryptString(value) {
      return Buffer.from(value).reverse().toString('utf8')
    },
  }
}

describe('local server TLS certificate lifecycle', () => {
  it('accepts RFC1918 IPv4 only and normalizes duplicates', () => {
    expect(isPrivateIpv4('10.0.0.8')).toBe(true)
    expect(isPrivateIpv4('172.20.1.4')).toBe(true)
    expect(isPrivateIpv4('192.168.1.3')).toBe(true)
    expect(isPrivateIpv4('127.0.0.1')).toBe(false)
    expect(isPrivateIpv4('8.8.8.8')).toBe(false)
    expect(normalizeAddresses(['192.168.1.3', '10.0.0.8', '192.168.1.3']))
      .toEqual(['10.0.0.8', '192.168.1.3'])
    expect(() => normalizeAddresses(['8.8.8.8'])).toThrow('Only private IPv4 addresses')
  })

  it('keeps a trusted root stable while renewing the IP-specific server certificate', async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-local-tls-'))
    const tlsDirectory = path.join(temporaryDirectory, 'tls')
    const safeStorage = testSafeStorage()
    const first = await loadOrCreateTlsBundle({
      tlsDirectory,
      addresses: ['192.168.20.5'],
      safeStorage,
    })
    const rootCertificate = new X509Certificate(first.rootCertificate)
    const authorityCurrent = JSON.parse(await readFile(path.join(tlsDirectory, 'authority', 'current.json'), 'utf8'))
    const current = JSON.parse(await readFile(path.join(tlsDirectory, 'servers', 'current.json'), 'utf8'))
    const firstServerCertificate = new X509Certificate(await readFile(
      path.join(tlsDirectory, 'servers', 'versions', current.serverId, 'server.cer'),
    ))
    const protectedRootKey = await readFile(path.join(tlsDirectory, 'authority', 'versions', authorityCurrent.authorityId, 'private-key.dpapi'))
    const protectedServerKey = await readFile(path.join(tlsDirectory, 'servers', 'versions', current.serverId, 'private-key.dpapi'))
    const expectedFingerprint = createHash('sha256').update(first.rootCertificate).digest('hex')

    expect(first.fingerprint.replaceAll(':', '').toLowerCase()).toBe(expectedFingerprint)
    expect(rootCertificate.ca).toBe(true)
    expect(firstServerCertificate.subjectAltName).toContain('IP Address:192.168.20.5')
    expect(protectedRootKey.toString('utf8')).not.toContain('BEGIN PRIVATE KEY')
    expect(protectedServerKey.toString('utf8')).not.toContain('BEGIN PRIVATE KEY')

    const unchanged = await loadOrCreateTlsBundle({
      tlsDirectory,
      addresses: ['192.168.20.5'],
      safeStorage,
    })
    expect(unchanged.fingerprint).toBe(first.fingerprint)
    expect(unchanged.cert).toBe(first.cert)
    expect(unchanged.key).toBe(first.key)

    const renewed = await loadOrCreateTlsBundle({
      tlsDirectory,
      addresses: ['192.168.20.6'],
      safeStorage,
    })
    const renewedCurrent = JSON.parse(await readFile(path.join(tlsDirectory, 'servers', 'current.json'), 'utf8'))
    const renewedServerCertificate = new X509Certificate(await readFile(
      path.join(tlsDirectory, 'servers', 'versions', renewedCurrent.serverId, 'server.cer'),
    ))
    expect(renewed.fingerprint).toBe(first.fingerprint)
    expect(renewedServerCertificate.subjectAltName).toContain('IP Address:192.168.20.6')
    expect(renewed.serverFingerprint).not.toBe(first.serverFingerprint)
    expect(renewed.cert).not.toBe(first.cert)
  })

  it('stops instead of replacing an unreadable trust root', async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'starburst-local-tls-'))
    const tlsDirectory = path.join(temporaryDirectory, 'tls')
    const safeStorage = testSafeStorage()
    const first = await loadOrCreateTlsBundle({ tlsDirectory, addresses: ['10.1.2.3'], safeStorage })
    const authorityCurrent = JSON.parse(await readFile(path.join(tlsDirectory, 'authority', 'current.json'), 'utf8'))
    const privateKeyPath = path.join(
      tlsDirectory,
      'authority',
      'versions',
      authorityCurrent.authorityId,
      'private-key.dpapi',
    )
    await writeFile(privateKeyPath, 'unreadable-test-ciphertext')

    await expect(loadOrCreateTlsBundle({ tlsDirectory, addresses: ['10.1.2.3'], safeStorage }))
      .rejects.toThrow('LOCAL_TLS_AUTHORITY_UNAVAILABLE')
    expect(await readFile(path.join(tlsDirectory, 'authority', 'current.json'), 'utf8'))
      .toContain(authorityCurrent.authorityId)
    expect(await readFile(path.join(tlsDirectory, 'authority', 'versions', authorityCurrent.authorityId, 'authority.cer')))
      .toEqual(first.rootCertificate)
  })
})
