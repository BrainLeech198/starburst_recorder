import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { CODE_TTL_MS, LocalPairingAuthority } = require('./pairingAuthority.cjs')

describe('local pairing authority', () => {
  it('issues a short-lived code that can be consumed only once', () => {
    let now = 1_000
    const authority = new LocalPairingAuthority({ now: () => now, randomInt: () => 42 })
    const issued = authority.createCode()
    expect(issued).toEqual({ code: '00000042', expiresAt: now + CODE_TTL_MS })
    expect(authority.consume('00000042', '192.168.1.8')).toBe(true)
    expect(authority.consume('00000042', '192.168.1.8')).toBe(false)

    const next = authority.createCode()
    now = next.expiresAt
    expect(authority.consume(next.code, '192.168.1.8')).toBe(false)
  })

  it('invalidates the code after five guesses and rate-limits each peer', () => {
    let now = 10_000
    const authority = new LocalPairingAuthority({ now: () => now, randomInt: () => 99 })
    authority.createCode()
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(authority.consume('12345678', '192.168.1.9')).toBe(false)
    }
    expect(authority.consume('00000099', '192.168.1.9')).toBe(false)

    authority.createCode()
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(authority.consume('12345678', '192.168.1.10')).toBe(false)
    }
    const rateLimitedCode = authority.createCode()
    expect(authority.consume(rateLimitedCode.code, '192.168.1.10')).toBe(false)
    now += 60_000
    expect(authority.consume(rateLimitedCode.code, '192.168.1.10')).toBe(true)
  })

  it('replacing the displayed code invalidates the previous one', () => {
    let next = 100
    const authority = new LocalPairingAuthority({ randomInt: () => next++ })
    const first = authority.createCode()
    const second = authority.createCode()
    expect(authority.consume(first.code)).toBe(false)
    expect(authority.consume(second.code)).toBe(true)
  })
})
