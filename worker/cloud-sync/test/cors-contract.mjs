import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../src/index.js'

const pwaOrigin = 'https://starburst-recorder.pages.dev'
const allowedOrigins = `${pwaOrigin},https://localhost`

function env(overrides = {}) {
  return {
    APP_ALLOWED_ORIGINS: allowedOrigins,
    CLOUD_SYNC_MODE: 'disabled',
    ...overrides,
  }
}

test('PWA preflight allows the exact app origin and required upload headers', async () => {
  const response = await worker.fetch(
    new Request('https://cloud-sync.example.workers.dev/v1/uploads', {
      method: 'OPTIONS',
      headers: {
        Origin: pwaOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type,x-chunk-sha256',
      },
    }),
    env(),
  )

  assert.equal(response.status, 204)
  assert.equal(response.headers.get('access-control-allow-origin'), pwaOrigin)
  assert.equal(response.headers.get('access-control-allow-methods'), 'GET, POST, PUT, DELETE')
  assert.equal(response.headers.get('access-control-allow-headers'), 'Authorization, Content-Type, X-Chunk-SHA256')
  assert.equal(response.headers.get('access-control-allow-credentials'), null)
  assert.equal(response.headers.get('vary'), 'Origin')
})

test('Android Capacitor origin can read snapshot integrity response headers', async () => {
  const response = await worker.fetch(
    new Request('https://cloud-sync.example.workers.dev/v1/snapshots/example/download', {
      headers: { Origin: 'https://localhost' },
    }),
    env(),
  )

  assert.equal(response.status, 503)
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://localhost')
  assert.equal(
    response.headers.get('access-control-expose-headers'),
    'ETag, X-Snapshot-Id, X-Manifest-Sha256',
  )
})

test('unknown and opaque origins are denied without reflecting the origin', async () => {
  for (const origin of ['https://evil.example', 'null']) {
    const response = await worker.fetch(
      new Request('https://cloud-sync.example.workers.dev/v1/snapshots', {
        headers: { Origin: origin },
      }),
      env(),
    )
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('access-control-allow-origin'), null)
    assert.equal((await response.json()).error.code, 'origin_not_allowed')
  }
})

test('preflight rejects unsupported methods and request headers', async () => {
  for (const [method, headers] of [
    ['PATCH', 'authorization'],
    ['POST', 'authorization,x-unknown-header'],
  ]) {
    const response = await worker.fetch(
      new Request('https://cloud-sync.example.workers.dev/v1/uploads', {
        method: 'OPTIONS',
        headers: {
          Origin: pwaOrigin,
          'Access-Control-Request-Method': method,
          'Access-Control-Request-Headers': headers,
        },
      }),
      env(),
    )
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('access-control-allow-origin'), null)
  }
})

test('a disallowed origin cannot use the health endpoint', async () => {
  const response = await worker.fetch(
    new Request('https://cloud-sync.example.workers.dev/health', {
      headers: { Origin: 'https://preview.starburst-recorder.pages.dev' },
    }),
    env(),
  )

  assert.equal(response.status, 403)
  assert.equal(response.headers.get('access-control-allow-origin'), null)
})
