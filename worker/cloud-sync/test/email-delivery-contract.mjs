import assert from 'node:assert/strict'
import test from 'node:test'
import { createSmtpOtpSender, isSmtpOtpConfigured } from '../src/emailDelivery.js'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function encode(value) {
  return encoder.encode(value)
}

function fakeSocket({ initialReply = '', writes, tlsSocket = null, rejectPassword = false }) {
  let controller
  let inData = false
  let closed = false
  const readable = new ReadableStream({
    start(value) {
      controller = value
      if (initialReply) respond(initialReply)
    },
  })

  function respond(value) {
    for (let offset = 0; offset < value.length; offset += 5) {
      controller.enqueue(encode(value.slice(offset, offset + 5)))
    }
  }

  const writable = new WritableStream({
    write(chunk) {
      const value = decoder.decode(chunk)
      writes.push(value)
      if (inData) {
        inData = false
        respond('250 queued\r\n')
        return
      }

      const command = value.replace(/\r\n$/, '')
      if (command.startsWith('EHLO ')) respond('250-smtp.example.invalid\r\n250-STARTTLS\r\n250 AUTH LOGIN\r\n')
      else if (command === 'STARTTLS') respond('220 ready for TLS\r\n')
      else if (command === 'AUTH LOGIN') respond('334 username\r\n')
      else if (command === btoa('smtp-user')) respond('334 password\r\n')
      else if (command === btoa('smtp-password')) respond(rejectPassword ? '535 rejected\r\n' : '235 authenticated\r\n')
      else if (command.startsWith('MAIL FROM:')) respond('250 sender accepted\r\n')
      else if (command.startsWith('RCPT TO:')) respond('250 recipient accepted\r\n')
      else if (command === 'DATA') {
        inData = true
        respond('354 end with dot\r\n')
      } else {
        throw new Error(`Unexpected SMTP command: ${command.slice(0, 40)}`)
      }
    },
  })

  return {
    readable,
    writable,
    startTls() {
      if (!tlsSocket) throw new Error('Unexpected STARTTLS')
      closed = true
      return tlsSocket
    },
    async close() { closed = true },
    wasClosed() { return closed },
  }
}

function smtpEnv(overrides = {}) {
  return {
    EMAIL_SMTP_HOST: 'smtp.example.invalid',
    EMAIL_SMTP_PORT: '587',
    EMAIL_SMTP_USERNAME: 'smtp-user',
    EMAIL_SMTP_PASSWORD: 'smtp-password',
    EMAIL_FROM_EMAIL: 'no-reply@example.invalid',
    ...overrides,
  }
}

test('SMTP sender uses STARTTLS, authenticates, and sends a UTF-8 OTP email', async () => {
  const plainWrites = []
  const tlsWrites = []
  const tls = fakeSocket({ writes: tlsWrites })
  const plain = fakeSocket({ initialReply: '220 smtp ready\r\n', writes: plainWrites, tlsSocket: tls })
  const connections = []
  const sendEmail = createSmtpOtpSender((address, options) => {
    connections.push({ address, options })
    return plain
  })

  await sendEmail(smtpEnv(), {
    recipient: 'User@example.invalid',
    code: '003027',
    expiresAt: Date.now() + 5 * 60_000,
  })

  assert.deepEqual(connections, [{
    address: { hostname: 'smtp.example.invalid', port: 587 },
    options: { secureTransport: 'starttls' },
  }])
  assert.deepEqual(plainWrites, ['EHLO starburst-recorder.invalid\r\n', 'STARTTLS\r\n'])
  assert.ok(tlsWrites.includes('AUTH LOGIN\r\n'))
  assert.ok(tlsWrites.includes(`${btoa('smtp-user')}\r\n`))
  assert.ok(tlsWrites.includes(`${btoa('smtp-password')}\r\n`))
  const message = tlsWrites.find((write) => write.startsWith('From:'))
  assert.match(message, /To: <user@example\.invalid>/)
  assert.match(message, /Content-Transfer-Encoding: base64/)
  const encodedBody = message.split('\r\n\r\n')[1].split('\r\n.\r\n')[0].replace(/\r\n/g, '')
  const bodyBytes = Uint8Array.from(atob(encodedBody), (character) => character.charCodeAt(0))
  assert.match(decoder.decode(bodyBytes), /003027/)
  assert.equal(plain.wasClosed(), true)
  assert.equal(tls.wasClosed(), true)
})

test('SMTP sender uses implicit TLS directly on port 465', async () => {
  const writes = []
  const secureSocket = fakeSocket({ initialReply: '220 smtp ready\r\n', writes })
  const connections = []
  const sendEmail = createSmtpOtpSender((address, options) => {
    connections.push({ address, options })
    return secureSocket
  })

  await sendEmail(smtpEnv({ EMAIL_SMTP_PORT: '465' }), {
    recipient: 'user@example.invalid',
    code: '003027',
    expiresAt: Date.now() + 5 * 60_000,
  })

  assert.deepEqual(connections, [{
    address: { hostname: 'smtp.example.invalid', port: 465 },
    options: { secureTransport: 'on' },
  }])
  assert.deepEqual(writes.slice(0, 2), [
    'EHLO starburst-recorder.invalid\r\n',
    'AUTH LOGIN\r\n',
  ])
  assert.equal(writes.includes('STARTTLS\r\n'), false)
  assert.ok(writes.includes(`${btoa('smtp-password')}\r\n`))
})

test('SMTP configuration refuses port 25 and incomplete credentials before connecting', async () => {
  let connectionCount = 0
  const sendEmail = createSmtpOtpSender(() => { connectionCount += 1 })
  const message = { recipient: 'user@example.invalid', code: '123456', expiresAt: Date.now() + 300_000 }

  assert.equal(isSmtpOtpConfigured(smtpEnv({ EMAIL_SMTP_PORT: '25' })), false)
  assert.equal(isSmtpOtpConfigured(smtpEnv({ EMAIL_SMTP_PORT: '465' })), true)
  await assert.rejects(sendEmail(smtpEnv({ EMAIL_SMTP_PORT: '25' }), message), /OTP_EMAIL_CONFIGURATION_INVALID/)
  await assert.rejects(sendEmail(smtpEnv({ EMAIL_SMTP_PASSWORD: '' }), message), /OTP_EMAIL_CONFIGURATION_INVALID/)
  assert.equal(connectionCount, 0)
})

test('SMTP rejection returns a generic delivery error without exposing server text', async () => {
  const plain = fakeSocket({ initialReply: '220 smtp ready\r\n', writes: [], tlsSocket: fakeSocket({ writes: [], rejectPassword: true }) })
  const sendEmail = createSmtpOtpSender(() => plain)

  await assert.rejects(
    sendEmail(smtpEnv(), { recipient: 'user@example.invalid', code: '123456', expiresAt: Date.now() + 300_000 }),
    { message: 'OTP_EMAIL_DELIVERY_FAILED' },
  )
})
