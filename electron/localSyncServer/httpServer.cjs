const https = require('node:https')
const os = require('node:os')
const { Readable } = require('node:stream')
const { pipeline } = require('node:stream/promises')
const { isPrivateIpv4, normalizeAddresses } = require('./tlsCertificates.cjs')

const DEFAULT_PORT = 48375
const FORWARDED_HEADERS = new Set([
  'accept',
  'access-control-request-headers',
  'access-control-request-method',
  'authorization',
  'content-length',
  'content-type',
  'origin',
  'x-chunk-sha256',
])
const BLOCKED_LOCAL_PATHS = new Set([
  '/v1/auth/otp/request',
  '/v1/auth/otp/verify',
])

function listLanIpv4NetworkAdapters(networkInterfaces = os.networkInterfaces(), includedAddresses = null) {
  const candidates = []
  for (const [name, entries] of Object.entries(networkInterfaces)) {
    for (const entry of entries ?? []) {
      const isIpv4 = entry.family === 'IPv4' || entry.family === 4
      if (!isIpv4 || entry.internal || !isPrivateIpv4(entry.address)) continue
      if (includedAddresses && !includedAddresses.includes(entry.address)) continue
      const adapterName = name.slice(0, 100)
      const virtual = /virtual|vmware|virtualbox|hyper[- ]?v|wsl|docker|vpn|tunnel|loopback/i.test(name)
      const rank = virtual ? 3 : /wi[- ]?fi|wireless|\bwlan\b|无线/i.test(name) ? 0 : /ethernet|以太网|有线/i.test(name) ? 1 : 2
      candidates.push({ address: entry.address, name: adapterName, rank })
    }
  }
  const unique = [...new Map(candidates.map((entry) => [entry.address, entry])).values()]
    .sort((left, right) => left.rank - right.rank || left.name.localeCompare(right.name))
  const recommended = unique.find((entry) => entry.rank < 3)?.address ?? unique[0]?.address
  return unique.map(({ address, name }) => ({ address, name, recommended: address === recommended }))
}

function listLanIpv4Addresses(networkInterfaces = os.networkInterfaces()) {
  return normalizeAddresses(listLanIpv4NetworkAdapters(networkInterfaces).map(({ address }) => address))
}

function allowedHostHeader(address, port) {
  return port === 443 ? address : `${address}:${port}`
}

function allowedHosts(addresses, port) {
  return new Set(addresses.map((address) => allowedHostHeader(address, port).toLowerCase()))
}

function safeJsonResponse(response, status, code, message) {
  const body = Buffer.from(JSON.stringify({ error: { code, message } }), 'utf8')
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.setHeader('content-length', String(body.byteLength))
  response.end(body)
}

function requestHeaders(incoming) {
  const headers = new Headers()
  for (const [name, value] of Object.entries(incoming)) {
    if (!FORWARDED_HEADERS.has(name.toLowerCase()) || typeof value !== 'string') continue
    headers.set(name, value)
  }
  return headers
}

function createWorkerRequestHandler({ worker, env, addresses, port }) {
  if (!worker || typeof worker.fetch !== 'function') throw new TypeError('A Cloud Sync Worker module is required')
  const acceptedHosts = allowedHosts(addresses, port)

  return async function handleRequest(incoming, outgoing) {
    const host = typeof incoming.headers.host === 'string' ? incoming.headers.host.toLowerCase() : ''
    if (!acceptedHosts.has(host)) {
      safeJsonResponse(outgoing, 421, 'host_not_allowed', '此服务器地址不接受该 Host。')
      return
    }

    let url
    try {
      url = new URL(incoming.url || '/', `https://${host}`)
    } catch {
      safeJsonResponse(outgoing, 400, 'invalid_request', '请求地址无效。')
      return
    }
    if (url.host.toLowerCase() !== host || url.protocol !== 'https:') {
      safeJsonResponse(outgoing, 421, 'host_not_allowed', '此服务器地址不接受该请求。')
      return
    }
    if (BLOCKED_LOCAL_PATHS.has(url.pathname)) {
      safeJsonResponse(outgoing, 404, 'not_found', '局域网服务器使用一次性配对，不提供短信验证码登录。')
      return
    }

    const method = String(incoming.method || 'GET').toUpperCase()
    const bodyAllowed = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'
    const headers = requestHeaders(incoming.headers)
    const peerAddress = incoming.socket?.remoteAddress
    if (typeof peerAddress === 'string' && peerAddress.length <= 128) {
      headers.set('x-local-peer-address', peerAddress)
    }
    const init = {
      method,
      headers,
    }
    if (bodyAllowed) {
      init.body = Readable.toWeb(incoming)
      init.duplex = 'half'
    }

    try {
      const response = await worker.fetch(new Request(url, init), env)
      outgoing.statusCode = response.status
      response.headers.forEach((value, name) => outgoing.setHeader(name, value))
      if (!response.body) {
        outgoing.end()
        return
      }
      await pipeline(Readable.fromWeb(response.body), outgoing)
    } catch (error) {
      if (outgoing.headersSent) {
        outgoing.destroy()
        return
      }
      safeJsonResponse(outgoing, 503, 'temporary_failure', '局域网同步服务暂时不可用。')
      // Never log request headers, paths, tokens, or response data.
      console.error(JSON.stringify({
        event: 'local_sync_request_failed',
        error: error instanceof Error ? error.name : 'unknown',
      }))
    }
  }
}

function closeHttpsServer(server) {
  if (!server.listening) return Promise.resolve()
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
  return new Promise((resolve) => {
    server.close(() => resolve())
  })
}

async function startLocalSyncListeners({ worker, env, tlsBundle, addresses, port = DEFAULT_PORT }) {
  if (!Array.isArray(addresses) || addresses.some((address) => !isPrivateIpv4(address))) {
    throw new Error('LOCAL_SERVER_PRIVATE_ADDRESS_REQUIRED')
  }
  const normalizedAddresses = normalizeAddresses(addresses)
  if (normalizedAddresses.length === 0) throw new Error('LOCAL_SERVER_PRIVATE_ADDRESS_REQUIRED')
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
    throw new TypeError('Local sync server port is outside the user range')
  }
  if (JSON.stringify(normalizeAddresses(tlsBundle?.addresses ?? [])) !== JSON.stringify(normalizedAddresses)) {
    throw new Error('LOCAL_TLS_ADDRESS_SET_CHANGED')
  }

  const pending = normalizedAddresses.map((address) => new Promise((resolve, reject) => {
    const handler = createWorkerRequestHandler({ worker, env, addresses: [address], port })
    const server = https.createServer({
      key: tlsBundle.key,
      cert: tlsBundle.cert,
      minVersion: 'TLSv1.2',
      maxHeaderSize: 16 * 1024,
    }, handler)
    const onError = (error) => reject(error)
    server.once('error', onError)
    server.listen(port, address, () => {
      server.removeListener('error', onError)
      server.on('error', () => { void closeHttpsServer(server) })
      resolve({ address, server })
    })
  }))
  const results = await Promise.allSettled(pending)
  const listeners = results.filter((result) => result.status === 'fulfilled').map((result) => result.value)
  const failure = results.find((result) => result.status === 'rejected')
  if (failure) {
    await Promise.all(listeners.map(({ server }) => closeHttpsServer(server)))
    const code = failure.reason?.code ?? 'LISTEN_FAILED'
    throw new Error(`LOCAL_SERVER_LISTEN_FAILED:${code}`)
  }

  let stopped = false
  return {
    port,
    addresses: normalizedAddresses,
    urls: normalizedAddresses.map((address) => `https://${allowedHostHeader(address, port)}`),
    async stop() {
      if (stopped) return
      stopped = true
      await Promise.all(listeners.map(({ server }) => closeHttpsServer(server)))
    },
  }
}

module.exports = {
  DEFAULT_PORT,
  allowedHostHeader,
  allowedHosts,
  createWorkerRequestHandler,
  listLanIpv4NetworkAdapters,
  listLanIpv4Addresses,
  startLocalSyncListeners,
}
