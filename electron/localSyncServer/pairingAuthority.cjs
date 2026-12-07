const nodeCrypto = require('node:crypto')

const CODE_RANGE = 100_000_000
const CODE_TTL_MS = 5 * 60 * 1000
const MAX_CODE_ATTEMPTS = 5
const MAX_IP_ATTEMPTS = 5
const IP_WINDOW_MS = 60 * 1000
const MAX_TRACKED_IPS = 256

class LocalPairingAuthority {
  constructor({ now = Date.now, randomInt = nodeCrypto.randomInt } = {}) {
    this.now = now
    this.randomInt = randomInt
    this.pending = null
    this.ipAttempts = new Map()
  }

  createCode() {
    const code = String(this.randomInt(0, CODE_RANGE)).padStart(8, '0')
    this.pending = {
      digest: nodeCrypto.createHash('sha256').update(code).digest(),
      expiresAt: this.now() + CODE_TTL_MS,
      attempts: 0,
    }
    return { code, expiresAt: this.pending.expiresAt }
  }

  consume(code, peerAddress = 'unknown') {
    const now = this.now()
    const peer = typeof peerAddress === 'string' && peerAddress.length <= 128 ? peerAddress : 'unknown'
    for (const [address, record] of this.ipAttempts) {
      if (now - record.startedAt >= IP_WINDOW_MS) this.ipAttempts.delete(address)
    }

    let attempts = this.ipAttempts.get(peer)
    if (!attempts) {
      attempts = { startedAt: now, count: 0 }
      this.ipAttempts.set(peer, attempts)
      if (this.ipAttempts.size > MAX_TRACKED_IPS) {
        const oldest = this.ipAttempts.keys().next().value
        if (oldest !== undefined) this.ipAttempts.delete(oldest)
      }
    }
    if (attempts.count >= MAX_IP_ATTEMPTS) return false
    attempts.count += 1

    if (!this.pending || this.pending.expiresAt <= now) {
      this.pending = null
      return false
    }

    const normalizedCode = typeof code === 'string' ? code : ''
    const candidateDigest = nodeCrypto.createHash('sha256').update(normalizedCode).digest()
    const matches = /^\d{8}$/.test(normalizedCode) && nodeCrypto.timingSafeEqual(this.pending.digest, candidateDigest)
    if (matches) {
      this.pending = null
      return true
    }

    this.pending.attempts += 1
    if (this.pending.attempts >= MAX_CODE_ATTEMPTS) this.pending = null
    return false
  }

  clear() {
    this.pending = null
    this.ipAttempts.clear()
  }
}

module.exports = { CODE_TTL_MS, LocalPairingAuthority }
