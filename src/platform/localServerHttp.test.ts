import { describe, expect, it, vi } from 'vitest'
import { createLocalServerFetch, type LocalServerHttpPlugin } from './localServerHttp'

function toBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string) {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

describe('Android local server Fetch transport', () => {
  it('sends binary bodies in bridge-sized pieces and lazily streams the response', async () => {
    const sent: Uint8Array[] = []
    const responseParts = [new Uint8Array([5, 6]), new Uint8Array([7])]
    let nextResponsePart = 0
    const plugin: LocalServerHttpPlugin = {
      async openRequest(options) {
        expect(options).toMatchObject({
          origin: 'https://192.168.1.20:48375',
          url: 'https://192.168.1.20:48375/v1/uploads/test/parts/1',
          method: 'PUT',
          bodyLength: 2,
        })
        expect(options.headers).toEqual({ 'x-chunk-sha256': 'abc' })
      },
      async writeRequestChunk(options) {
        sent.push(fromBase64(options.chunkBase64))
      },
      async finishRequest() {
        return { status: 200, headers: { etag: '"part"' }, hasBody: true }
      },
      async readResponseChunk() {
        const next = responseParts[nextResponsePart]
        nextResponsePart += 1
        return next
          ? { done: false, chunkBase64: toBase64(next) }
          : { done: true, chunkBase64: '' }
      },
      cancelRequest: vi.fn(async () => {}),
    }
    const fetchLocal = createLocalServerFetch(plugin)
    const backing = new Uint8Array([9, 1, 2, 8])

    const response = await fetchLocal('https://192.168.1.20:48375/v1/uploads/test/parts/1', {
      method: 'PUT',
      headers: { 'x-chunk-sha256': 'abc' },
      body: backing.subarray(1, 3),
      credentials: 'omit',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('etag')).toBe('"part"')
    expect(nextResponsePart).toBe(0)
    expect(sent).toEqual([new Uint8Array([1, 2])])
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([5, 6, 7])
    expect(nextResponsePart).toBe(3)
    expect(plugin.cancelRequest).not.toHaveBeenCalled()
  })

  it('splits request bytes into small Base64 bridge messages', async () => {
    const chunkLengths: number[] = []
    const plugin: LocalServerHttpPlugin = {
      async openRequest(options) { expect(options.bodyLength).toBe(192 * 1024 + 1) },
      async writeRequestChunk(options) { chunkLengths.push(fromBase64(options.chunkBase64).byteLength) },
      async finishRequest() { return { status: 204, headers: {}, hasBody: false } },
      async readResponseChunk() { throw new Error('A 204 response has no body') },
      async cancelRequest() {},
    }
    const fetchLocal = createLocalServerFetch(plugin)
    const body = new Uint8Array(192 * 1024 + 1)

    const response = await fetchLocal('https://192.168.1.20:48375/v1/local/pair', {
      method: 'POST',
      body,
      credentials: 'omit',
    })

    expect(response.status).toBe(204)
    expect(response.body).toBeNull()
    expect(chunkLengths).toEqual([192 * 1024, 1])
  })

  it('rejects credentialed requests before opening a native connection', async () => {
    const plugin = {
      openRequest: vi.fn(async () => {}),
      writeRequestChunk: vi.fn(async () => {}),
      finishRequest: vi.fn(async () => ({ status: 204, headers: {}, hasBody: false })),
      readResponseChunk: vi.fn(async () => ({ done: true, chunkBase64: '' })),
      cancelRequest: vi.fn(async () => {}),
    } as unknown as LocalServerHttpPlugin
    const fetchLocal = createLocalServerFetch(plugin)

    await expect(fetchLocal('https://192.168.1.20:48375/v1/local/pair', {
      method: 'POST',
      credentials: 'include',
    })).rejects.toThrow('local_sync_credentials_not_allowed')
    expect(plugin.openRequest).not.toHaveBeenCalled()
  })
})
