import { Capacitor, registerPlugin } from '@capacitor/core'

const BRIDGE_CHUNK_BYTES = 192 * 1024

export interface LocalServerHttpPlugin {
  openRequest: (options: {
    requestId: string
    origin: string
    url: string
    method: string
    headers: Record<string, string>
    bodyLength: number
  }) => Promise<void>
  writeRequestChunk: (options: { requestId: string; chunkBase64: string }) => Promise<void>
  finishRequest: (options: { requestId: string }) => Promise<{
    status: number
    headers: Record<string, string>
    hasBody: boolean
  }>
  readResponseChunk: (options: { requestId: string; maxBytes: number }) => Promise<{
    done: boolean
    chunkBase64: string
  }>
  cancelRequest: (options: { requestId: string }) => Promise<void>
}

const androidPlugin = registerPlugin<LocalServerHttpPlugin>('LocalServerHttp')

function encodeBase64(bytes: Uint8Array) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    const end = Math.min(bytes.length, offset + 8192)
    for (let index = offset; index < end; index += 1) binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary)
}

function decodeBase64(value: string) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function bodyBytes(body: BodyInit | null | undefined) {
  if (body == null) return new Uint8Array(0)
  if (typeof body === 'string') return new TextEncoder().encode(body)
  if (body instanceof ArrayBuffer) return new Uint8Array(body)
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
  throw new TypeError('local_sync_body_unsupported')
}

function abortError() {
  return new DOMException('The local sync request was aborted.', 'AbortError')
}

/** Create a Fetch-compatible transport that relies on a native, per-origin CA pin. */
export function createLocalServerFetch(plugin: LocalServerHttpPlugin): typeof fetch {
  return async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const requestUrl = input instanceof URL ? input.href : input
    if (typeof requestUrl !== 'string') throw new TypeError('local_sync_request_object_unsupported')
    if (init.credentials !== undefined && init.credentials !== 'omit') {
      throw new TypeError('local_sync_credentials_not_allowed')
    }
    const url = new URL(requestUrl)
    const origin = url.origin
    const requestId = crypto.randomUUID()
    const method = (init.method ?? 'GET').toUpperCase()
    const headers = Object.fromEntries(new Headers(init.headers).entries())
    const bytes = bodyBytes(init.body)
    const signal = init.signal
    let opened = false
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null
    let abortListener: (() => void) | null = null
    const removeAbortListener = () => {
      if (signal && abortListener) signal.removeEventListener('abort', abortListener)
      abortListener = null
    }
    const cancelNativeRequest = async () => {
      if (opened) {
        opened = false
        try { await plugin.cancelRequest({ requestId }) } catch { /* The native timeout also closes idle requests. */ }
      }
      removeAbortListener()
    }

    if (signal?.aborted) throw abortError()
    abortListener = () => {
      void cancelNativeRequest()
      try { streamController?.error(abortError()) } catch { /* The stream may already be closed. */ }
    }
    signal?.addEventListener('abort', abortListener, { once: true })

    try {
      await plugin.openRequest({
        requestId,
        origin,
        url: url.href,
        method,
        headers,
        bodyLength: bytes.byteLength,
      })
      opened = true
      for (let offset = 0; offset < bytes.byteLength; offset += BRIDGE_CHUNK_BYTES) {
        if (signal?.aborted) throw abortError()
        const chunk = bytes.subarray(offset, Math.min(bytes.byteLength, offset + BRIDGE_CHUNK_BYTES))
        await plugin.writeRequestChunk({ requestId, chunkBase64: encodeBase64(chunk) })
      }
      if (signal?.aborted) throw abortError()
      const response = await plugin.finishRequest({ requestId })
      if (!Number.isInteger(response.status) || response.status < 200 || response.status > 599) {
        throw new TypeError('local_sync_response_status_invalid')
      }
      const responseHeaders = new Headers(response.headers)
      const responseBodyAllowed = ![204, 205, 304].includes(response.status)
      if (!response.hasBody || !responseBodyAllowed) {
        opened = false
        removeAbortListener()
        return new Response(null, { status: response.status, headers: responseHeaders })
      }

      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          streamController = controller
          try {
            if (signal?.aborted) throw abortError()
            const result = await plugin.readResponseChunk({ requestId, maxBytes: BRIDGE_CHUNK_BYTES })
            if (result.done) {
              opened = false
              controller.close()
              removeAbortListener()
              return
            }
            controller.enqueue(decodeBase64(result.chunkBase64))
          } catch (error) {
            await cancelNativeRequest()
            controller.error(error)
          }
        },
        async cancel() {
          await cancelNativeRequest()
        },
      }, { highWaterMark: 0 })
      return new Response(body, { status: response.status, headers: responseHeaders })
    } catch (error) {
      await cancelNativeRequest()
      throw error
    }
  }
}

/** Android-only public entry point; trust must already be stored for this exact HTTPS origin. */
export function createAndroidLocalServerFetch(): typeof fetch {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    throw new Error('local_server_http_android_only')
  }
  return createLocalServerFetch(androidPlugin)
}

/** Desktop HTTPS is forwarded to Electron main, which applies a per-origin CA pin. */
export function createDesktopLocalServerFetch(): typeof fetch {
  if (!window.desktop?.isDesktop) throw new Error('local_server_http_desktop_only')
  return createLocalServerFetch(window.desktop.localSyncClient)
}
