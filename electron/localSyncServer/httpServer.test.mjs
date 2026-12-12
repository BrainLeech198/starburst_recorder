import { createRequire } from 'node:module'
import { Buffer } from 'node:buffer'
import { Readable, Writable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const {
  allowedHostHeader,
  allowedHosts,
  createWorkerRequestHandler,
  listLanIpv4Addresses,
  listLanIpv4NetworkAdapters,
  startLocalSyncListeners,
} = require('./httpServer.cjs')

function responseSink() {
  const chunks = []
  const sink = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk))
      callback()
    },
    final(callback) {
      this.body = Buffer.concat(chunks).toString('utf8')
      callback()
    },
  })
  sink.headers = {}
  sink.statusCode = 0
  sink.setHeader = (name, value) => { sink.headers[name.toLowerCase()] = value }
  return sink
}

describe('local sync HTTPS listener boundaries', () => {
  it('lists only unique private IPv4 addresses from active interfaces', () => {
    expect(listLanIpv4Addresses({
      wifi: [
        { family: 'IPv4', address: '192.168.1.7', internal: false },
        { family: 6, address: 'fe80::1', internal: false },
        { family: 4, address: '192.168.1.7', internal: false },
      ],
      vpn: [{ family: 4, address: '10.8.0.2', internal: false }],
      loopback: [{ family: 4, address: '127.0.0.1', internal: true }],
      public: [{ family: 4, address: '8.8.8.8', internal: false }],
    })).toEqual(['10.8.0.2', '192.168.1.7'])
  })

  it('labels adapters and recommends Wi-Fi before virtual network adapters', () => {
    const adapters = listLanIpv4NetworkAdapters({
      'VMware Network Adapter': [{ family: 'IPv4', address: '192.168.200.1', internal: false }],
      Ethernet: [{ family: 'IPv4', address: '192.168.1.9', internal: false }],
      WLAN: [{ family: 'IPv4', address: '192.168.1.7', internal: false }],
    })
    expect(adapters).toEqual([
      { address: '192.168.1.7', name: 'WLAN', recommended: true },
      { address: '192.168.1.9', name: 'Ethernet', recommended: false },
      { address: '192.168.200.1', name: 'VMware Network Adapter', recommended: false },
    ])
  })

  it('forwards a request only when Host exactly matches a bound private address', async () => {
    const workerFetch = vi.fn(async (request, env) => {
      expect(request.url).toBe('https://192.168.1.7:48375/health')
      expect(request.headers.get('origin')).toBe('https://localhost')
      expect(request.headers.get('x-local-peer-address')).toBe('192.168.1.20')
      expect(env.mode).toBe('local-test')
      return {
        status: 200,
        headers: { forEach(callback) { callback('application/json', 'content-type') } },
        body: Readable.toWeb(Readable.from([Buffer.from('{"ok":true}') ])),
      }
    })
    const handler = createWorkerRequestHandler({
      worker: { fetch: workerFetch },
      env: { mode: 'local-test' },
      addresses: ['192.168.1.7'],
      port: 48375,
    })
    const outgoing = responseSink()

    await handler({
      method: 'GET',
      url: '/health',
      headers: {
        host: '192.168.1.7:48375',
        origin: 'https://localhost',
        cookie: 'must-not-forward',
        'x-local-peer-address': 'spoofed-by-client',
      },
      socket: { remoteAddress: '192.168.1.20' },
    }, outgoing)

    expect(workerFetch).toHaveBeenCalledTimes(1)
    expect(outgoing.statusCode).toBe(200)
    expect(outgoing.body).toBe('{"ok":true}')
    const forwardedRequest = workerFetch.mock.calls[0][0]
    expect(forwardedRequest.headers.has('cookie')).toBe(false)
  })

  it('rejects spoofed hosts and legacy OTP routes before reaching the Worker', async () => {
    const workerFetch = vi.fn()
    const handler = createWorkerRequestHandler({
      worker: { fetch: workerFetch },
      env: {},
      addresses: ['192.168.1.7'],
      port: 48375,
    })
    const spoofed = responseSink()
    await handler({ method: 'GET', url: '/health', headers: { host: 'example.com' } }, spoofed)
    expect(spoofed.statusCode).toBe(421)

    const otp = responseSink()
    await handler({
      method: 'POST',
      url: '/v1/auth/otp/request',
      headers: { host: '192.168.1.7:48375' },
    }, otp)
    expect(otp.statusCode).toBe(404)
    expect(workerFetch).not.toHaveBeenCalled()
  })

  it('does not start with a public address, privileged port, or mismatched certificate SAN set', async () => {
    const common = {
      worker: { fetch: vi.fn() },
      env: {},
      tlsBundle: { addresses: ['192.168.1.7'], key: 'key', cert: 'cert' },
      port: 48375,
    }
    await expect(startLocalSyncListeners({ ...common, addresses: ['8.8.8.8'] }))
      .rejects.toThrow('LOCAL_SERVER_PRIVATE_ADDRESS_REQUIRED')
    await expect(startLocalSyncListeners({ ...common, addresses: ['192.168.1.7'], port: 443 }))
      .rejects.toThrow('Local sync server port is outside the user range')
    await expect(startLocalSyncListeners({
      ...common,
      addresses: ['192.168.1.8'],
    })).rejects.toThrow('LOCAL_TLS_ADDRESS_SET_CHANGED')
  })

  it('formats explicit non-default ports in addresses and host allowlists', () => {
    expect(allowedHostHeader('192.168.1.7', 48375)).toBe('192.168.1.7:48375')
    expect(allowedHostHeader('192.168.1.7', 443)).toBe('192.168.1.7')
    expect(allowedHosts(['192.168.1.7'], 48375).has('192.168.1.7:48375')).toBe(true)
  })
})
