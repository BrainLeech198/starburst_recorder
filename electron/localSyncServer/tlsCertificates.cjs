const fs = require('node:fs')
const path = require('node:path')
const nodeCrypto = require('node:crypto')
const tls = require('node:tls')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SERVER_CERT_DAYS = 397
const ROOT_CERT_DAYS = 3650
const RENEW_WITHIN_MS = 30 * 24 * 60 * 60 * 1000

function isPrivateIpv4(address) {
  if (typeof address !== 'string') return false
  const parts = address.split('.')
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return false
  const octets = parts.map(Number)
  if (octets.some((part) => part < 0 || part > 255)) return false
  const [first, second] = octets
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168)
}

function normalizeAddresses(addresses) {
  if (!Array.isArray(addresses)) throw new TypeError('LAN IPv4 addresses are required')
  const unique = [...new Set(addresses)]
  if (unique.some((address) => !isPrivateIpv4(address))) {
    throw new TypeError('Only private IPv4 addresses may be added to the server certificate')
  }
  return unique.sort()
}

function der(tag, value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value)
  let length
  if (bytes.length < 0x80) {
    length = Buffer.from([bytes.length])
  } else {
    let remaining = bytes.length
    const encoded = []
    while (remaining > 0) {
      encoded.unshift(remaining & 0xff)
      remaining = Math.floor(remaining / 256)
    }
    length = Buffer.from([0x80 | encoded.length, ...encoded])
  }
  return Buffer.concat([Buffer.from([tag]), length, bytes])
}

function sequence(...values) {
  return der(0x30, Buffer.concat(values))
}

function set(...values) {
  return der(0x31, Buffer.concat(values))
}

function oid(value) {
  const components = value.split('.').map(Number)
  if (components.length < 2 || components.some((part) => !Number.isSafeInteger(part) || part < 0)) {
    throw new TypeError('Invalid certificate OID')
  }
  const encoded = []
  const subIdentifiers = [40 * components[0] + components[1], ...components.slice(2)]
  for (const subIdentifier of subIdentifiers) {
    const digits = [subIdentifier & 0x7f]
    let remaining = Math.floor(subIdentifier / 128)
    while (remaining > 0) {
      digits.unshift(0x80 | (remaining & 0x7f))
      remaining = Math.floor(remaining / 128)
    }
    encoded.push(...digits)
  }
  return der(0x06, Buffer.from(encoded))
}

function integer(value) {
  let bytes = Buffer.isBuffer(value) ? Buffer.from(value) : Buffer.from([value])
  while (bytes.length > 1 && bytes[0] === 0) bytes = bytes.subarray(1)
  if (bytes[0] & 0x80) bytes = Buffer.concat([Buffer.from([0]), bytes])
  return der(0x02, bytes)
}

function bitString(value, unusedBits = 0) {
  return der(0x03, Buffer.concat([Buffer.from([unusedBits]), value]))
}

function boolean(value) {
  return der(0x01, Buffer.from([value ? 0xff : 0]))
}

function octetString(value) {
  return der(0x04, value)
}

function distinguishedName(commonName) {
  return sequence(set(sequence(oid('2.5.4.3'), der(0x0c, Buffer.from(commonName, 'utf8')))))
}

function utcTime(date) {
  const two = (value) => String(value).padStart(2, '0')
  const year = date.getUTCFullYear() % 100
  const value = `${two(year)}${two(date.getUTCMonth() + 1)}${two(date.getUTCDate())}` +
    `${two(date.getUTCHours())}${two(date.getUTCMinutes())}${two(date.getUTCSeconds())}Z`
  return der(0x17, Buffer.from(value, 'ascii'))
}

function certificateExtension(identifier, encodedValue, critical = false) {
  return sequence(
    oid(identifier),
    ...(critical ? [boolean(true)] : []),
    octetString(encodedValue),
  )
}

function subjectKeyIdentifier(publicKeyDer) {
  return nodeCrypto.createHash('sha1').update(publicKeyDer).digest()
}

function authorityKeyIdentifier(identifier) {
  return sequence(der(0x80, identifier))
}

function ipv4Bytes(address) {
  return Buffer.from(address.split('.').map(Number))
}

function buildCertificate({ subject, issuer, publicKeyDer, issuerPrivateKey, serial, extensions, notBefore, notAfter }) {
  const signatureAlgorithm = sequence(oid('1.2.840.113549.1.1.11'), der(0x05, Buffer.alloc(0)))
  const tbs = sequence(
    der(0xa0, integer(2)),
    integer(serial),
    signatureAlgorithm,
    issuer,
    sequence(utcTime(notBefore), utcTime(notAfter)),
    subject,
    publicKeyDer,
    der(0xa3, sequence(...extensions)),
  )
  const signature = nodeCrypto.sign('sha256', tbs, issuerPrivateKey)
  return sequence(tbs, signatureAlgorithm, bitString(signature))
}

function publicPem(certificateDer) {
  const lines = certificateDer.toString('base64').match(/.{1,64}/g).join('\n')
  return `-----BEGIN CERTIFICATE-----\n${lines}\n-----END CERTIFICATE-----\n`
}

function createKeyPair() {
  return nodeCrypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
}

function createRootCertificate(now = new Date()) {
  const keyPair = createKeyPair()
  const subject = distinguishedName('Starburst Recorder LAN Root')
  const identifier = subjectKeyIdentifier(keyPair.publicKey)
  const certificate = buildCertificate({
    subject,
    issuer: subject,
    publicKeyDer: keyPair.publicKey,
    issuerPrivateKey: keyPair.privateKey,
    serial: nodeCrypto.randomBytes(16),
    notBefore: new Date(now.getTime() - 5 * 60 * 1000),
    notAfter: new Date(now.getTime() + ROOT_CERT_DAYS * 24 * 60 * 60 * 1000),
    extensions: [
      certificateExtension('2.5.29.19', sequence(boolean(true)), true),
      certificateExtension('2.5.29.15', bitString(Buffer.from([0x86]), 1), true),
      certificateExtension('2.5.29.14', octetString(identifier)),
    ],
  })
  return { certificate, privateKey: keyPair.privateKey }
}

function createServerCertificate({ rootCertificate, rootPrivateKey, addresses, now = new Date() }) {
  const keyPair = createKeyPair()
  const subject = distinguishedName('starburst-sync.local')
  const root = new nodeCrypto.X509Certificate(rootCertificate)
  const rootIdentifier = subjectKeyIdentifier(root.publicKey.export({ type: 'spki', format: 'der' }))
  const sans = [
    der(0x82, Buffer.from('starburst-sync.local', 'ascii')),
    der(0x82, Buffer.from('localhost', 'ascii')),
    der(0x87, ipv4Bytes('127.0.0.1')),
    ...addresses.map((address) => der(0x87, ipv4Bytes(address))),
  ]
  const certificate = buildCertificate({
    subject,
    issuer: root.subject ? distinguishedName('Starburst Recorder LAN Root') : subject,
    publicKeyDer: keyPair.publicKey,
    issuerPrivateKey: rootPrivateKey,
    serial: nodeCrypto.randomBytes(16),
    notBefore: new Date(now.getTime() - 5 * 60 * 1000),
    notAfter: new Date(now.getTime() + SERVER_CERT_DAYS * 24 * 60 * 60 * 1000),
    extensions: [
      certificateExtension('2.5.29.19', sequence(), true),
      certificateExtension('2.5.29.15', bitString(Buffer.from([0xa0]), 5), true),
      certificateExtension('2.5.29.37', sequence(oid('1.3.6.1.5.5.7.3.1'))),
      certificateExtension('2.5.29.17', sequence(...sans)),
      certificateExtension('2.5.29.14', octetString(subjectKeyIdentifier(keyPair.publicKey))),
      certificateExtension('2.5.29.35', authorityKeyIdentifier(rootIdentifier)),
    ],
  })
  return { certificate, privateKey: keyPair.privateKey }
}

function secureSecretStorage(safeStorage) {
  if (
    !safeStorage ||
    typeof safeStorage.isEncryptionAvailable !== 'function' ||
    !safeStorage.isEncryptionAvailable() ||
    typeof safeStorage.encryptString !== 'function' ||
    typeof safeStorage.decryptString !== 'function'
  ) {
    throw new Error('LOCAL_TLS_SECURE_STORAGE_UNAVAILABLE')
  }
}

function atomicWrite(filePath, bytes) {
  const temporaryPath = `${filePath}.${nodeCrypto.randomUUID()}.tmp`
  let descriptor
  try {
    descriptor = fs.openSync(temporaryPath, 'wx')
    fs.writeFileSync(descriptor, bytes)
    fs.fsyncSync(descriptor)
    fs.closeSync(descriptor)
    descriptor = undefined
    fs.renameSync(temporaryPath, filePath)
  } catch (error) {
    if (descriptor !== undefined) fs.closeSync(descriptor)
    fs.rmSync(temporaryPath, { force: true })
    throw error
  }
}

function certificateFingerprint(certificate) {
  return nodeCrypto.createHash('sha256').update(certificate).digest('hex').match(/.{2}/g).join(':').toUpperCase()
}

function readJson(filePath) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

function writeJsonAtomic(filePath, value) {
  atomicWrite(filePath, Buffer.from(JSON.stringify(value), 'utf8'))
}

function versionPath(root, versionId) {
  if (!UUID.test(versionId ?? '')) return null
  return path.join(root, versionId)
}

function decryptPrivateKey(safeStorage, filePath) {
  try { return safeStorage.decryptString(fs.readFileSync(filePath)) }
  catch (error) { throw new Error('LOCAL_TLS_SECRET_UNAVAILABLE', { cause: error }) }
}

function expiresSoon(certificate) {
  const validTo = new Date(certificate.validTo).getTime()
  return !Number.isFinite(validTo) || validTo < Date.now() + RENEW_WITHIN_MS
}

function writeVersionDirectory(parentDirectory, versionId, files) {
  const temporaryDirectory = path.join(parentDirectory, `.generating-${versionId}`)
  fs.mkdirSync(temporaryDirectory, { recursive: false })
  try {
    for (const [name, contents] of Object.entries(files)) {
      const filePath = path.join(temporaryDirectory, name)
      const bytes = Buffer.isBuffer(contents) ? contents : Buffer.from(contents)
      const descriptor = fs.openSync(filePath, 'wx')
      try { fs.writeFileSync(descriptor, bytes); fs.fsyncSync(descriptor) } finally { fs.closeSync(descriptor) }
    }
    const finalDirectory = path.join(parentDirectory, versionId)
    fs.renameSync(temporaryDirectory, finalDirectory)
    return finalDirectory
  } catch (error) {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true })
    throw error
  }
}

function readVersion(root, versionId) {
  const directory = versionPath(root, versionId)
  if (!directory || path.dirname(directory) !== root) return null
  return directory
}

async function loadOrCreateTlsBundle({ tlsDirectory, addresses, safeStorage }) {
  secureSecretStorage(safeStorage)
  const normalizedAddresses = normalizeAddresses(addresses)
  if (normalizedAddresses.length === 0) throw new Error('LOCAL_TLS_LAN_ADDRESS_REQUIRED')

  const root = path.resolve(tlsDirectory)
  const authorityVersions = path.join(root, 'authority', 'versions')
  const authorityCurrentPath = path.join(root, 'authority', 'current.json')
  const serverVersions = path.join(root, 'servers', 'versions')
  const serverCurrentPath = path.join(root, 'servers', 'current.json')
  fs.mkdirSync(authorityVersions, { recursive: true })
  fs.mkdirSync(serverVersions, { recursive: true })

  let authorityState = readJson(authorityCurrentPath)
  let authorityDirectory = authorityState && readVersion(authorityVersions, authorityState.authorityId)
  let rootCertificate
  let rootPrivateKey
  let authorityChanged = false
  if (authorityState && !authorityDirectory) throw new Error('LOCAL_TLS_AUTHORITY_POINTER_INVALID')
  if (!authorityState && fs.readdirSync(authorityVersions, { withFileTypes: true }).some((entry) => entry.isDirectory())) {
    throw new Error('LOCAL_TLS_AUTHORITY_STATE_MISSING')
  }
  if (authorityState) {
    try {
      rootCertificate = fs.readFileSync(path.join(authorityDirectory, 'authority.cer'))
      rootPrivateKey = decryptPrivateKey(safeStorage, path.join(authorityDirectory, 'private-key.dpapi'))
      const root = new nodeCrypto.X509Certificate(rootCertificate)
      const privateKey = nodeCrypto.createPrivateKey(rootPrivateKey)
      if (!root.ca || !root.checkPrivateKey(privateKey)) throw new Error('LOCAL_TLS_AUTHORITY_KEY_MISMATCH')
      if (expiresSoon(root)) authorityChanged = true
    } catch (error) {
      throw new Error('LOCAL_TLS_AUTHORITY_UNAVAILABLE', { cause: error })
    }
  }

  if (!authorityDirectory || authorityChanged) {
    const authority = createRootCertificate()
    const authorityId = nodeCrypto.randomUUID()
    authorityDirectory = writeVersionDirectory(authorityVersions, authorityId, {
      'authority.cer': authority.certificate,
      'authority.pem': publicPem(authority.certificate),
      'private-key.dpapi': safeStorage.encryptString(authority.privateKey),
    })
    rootCertificate = authority.certificate
    rootPrivateKey = authority.privateKey
    authorityState = { authorityId, fingerprint: certificateFingerprint(rootCertificate), createdAt: Date.now() }
    writeJsonAtomic(authorityCurrentPath, authorityState)
    authorityChanged = true
  }

  let serverState = readJson(serverCurrentPath)
  let serverDirectory = serverState && readVersion(serverVersions, serverState.serverId)
  let serverPrivateKey
  let serverCertificate
  const currentAddressMatch = serverState &&
    serverState.authorityId === authorityState.authorityId &&
    JSON.stringify(serverState.addresses) === JSON.stringify(normalizedAddresses)

  if (serverDirectory && currentAddressMatch && !authorityChanged) {
    try {
      serverCertificate = fs.readFileSync(path.join(serverDirectory, 'server.cer'))
      serverPrivateKey = decryptPrivateKey(safeStorage, path.join(serverDirectory, 'private-key.dpapi'))
      const parsedServer = new nodeCrypto.X509Certificate(serverCertificate)
      const parsedRoot = new nodeCrypto.X509Certificate(rootCertificate)
      const key = nodeCrypto.createPrivateKey(serverPrivateKey)
      if (!parsedServer.verify(parsedRoot.publicKey) || !parsedServer.checkPrivateKey(key) || expiresSoon(parsedServer)) {
        serverDirectory = null
      }
    } catch {
      serverDirectory = null
    }
  } else {
    serverDirectory = null
  }

  if (!serverDirectory) {
    const server = createServerCertificate({ rootCertificate, rootPrivateKey, addresses: normalizedAddresses })
    const serverId = nodeCrypto.randomUUID()
    writeVersionDirectory(serverVersions, serverId, {
      'server.cer': server.certificate,
      'server.pem': publicPem(server.certificate),
      'private-key.dpapi': safeStorage.encryptString(server.privateKey),
      'addresses.json': JSON.stringify(normalizedAddresses),
    })
    serverCertificate = server.certificate
    serverPrivateKey = server.privateKey
    serverState = {
      serverId,
      authorityId: authorityState.authorityId,
      addresses: normalizedAddresses,
      createdAt: Date.now(),
    }
    writeJsonAtomic(serverCurrentPath, serverState)
  }

  const authorityPem = fs.readFileSync(path.join(authorityDirectory, 'authority.pem'), 'utf8')
  const serverPem = publicPem(serverCertificate)
  const certificateChain = `${serverPem}${authorityPem}`
  const context = tls.createSecureContext({ key: serverPrivateKey, cert: certificateChain, minVersion: 'TLSv1.2' })
  return {
    key: serverPrivateKey,
    cert: certificateChain,
    secureContext: context,
    rootCertificate,
    rootCertificatePath: path.join(authorityDirectory, 'authority.cer'),
    fingerprint: certificateFingerprint(rootCertificate),
    serverFingerprint: certificateFingerprint(serverCertificate),
    addresses: normalizedAddresses,
  }
}

module.exports = { isPrivateIpv4, loadOrCreateTlsBundle, normalizeAddresses }
