import { normalizeEmail } from './auth.js'

const ALLOWED_SMTP_PORTS = new Set([465, 587, 2525])
const SMTP_TIMEOUT_MS = 10_000

function smtpConfig(env) {
  const host = typeof env.EMAIL_SMTP_HOST === 'string' ? env.EMAIL_SMTP_HOST.trim() : ''
  const labels = host.split('.')
  const port = env.EMAIL_SMTP_PORT === undefined ? 587 : Number(env.EMAIL_SMTP_PORT)
  const username = typeof env.EMAIL_SMTP_USERNAME === 'string' ? env.EMAIL_SMTP_USERNAME : ''
  const password = typeof env.EMAIL_SMTP_PASSWORD === 'string' ? env.EMAIL_SMTP_PASSWORD : ''
  const from = normalizeEmail(env.EMAIL_FROM_EMAIL)

  if (
    host.length > 253 ||
    labels.length < 2 ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
    !ALLOWED_SMTP_PORTS.has(port) ||
    username.length === 0 || username.length > 512 || /[\r\n]/.test(username) ||
    password.length === 0 || password.length > 512 || /[\r\n]/.test(password) ||
    !from
  ) {
    return null
  }

  return { host, port, username, password, from }
}

export function isSmtpOtpConfigured(env) {
  return smtpConfig(env) !== null
}

function base64Utf8(value, encoder) {
  const bytes = encoder.encode(value)
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function wrapBase64(value) {
  return value.match(/.{1,76}/g)?.join('\r\n') ?? ''
}

function releaseLockQuietly(lock) {
  try {
    lock?.releaseLock()
  } catch {
    return
  }
}

async function closeQuietly(socket) {
  try {
    await socket?.close()
  } catch {
    return
  }
}

function otpMessage({ from, to, code, expiresAt }, encoder) {
  const minutesRemaining = Math.max(1, Math.ceil((expiresAt - Date.now()) / 60_000))
  const text = `您的星芒记录者验证码是：${code}。验证码将在 ${minutesRemaining} 分钟后过期，请勿告诉他人。如果不是您请求的，请忽略此邮件。`
  const subject = `=?UTF-8?B?${base64Utf8('星芒记录者登录验证码', encoder)}?=`
  const body = wrapBase64(base64Utf8(text, encoder))
  return [
    `From: <${from}>`,
    `To: <${to}>`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n')
}

export function createSmtpOtpSender(connect) {
  if (typeof connect !== 'function') throw new TypeError('SMTP_CONNECT_REQUIRED')

  return async function sendSmtpOtp(env, { recipient, code, expiresAt }) {
    const config = smtpConfig(env)
    const to = normalizeEmail(recipient)
    if (!config || !to || !/^\d{6}$/.test(code) || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
      throw new Error('OTP_EMAIL_CONFIGURATION_INVALID')
    }

    const encoder = new TextEncoder()
    let socket
    let reader
    let writer
    let decoder = new TextDecoder()
    let responseBuffer = ''
    let timeoutId

    function attachSocket(nextSocket) {
      socket = nextSocket
      reader = socket.readable.getReader()
      writer = socket.writable.getWriter()
      decoder = new TextDecoder()
      responseBuffer = ''
    }

    async function readReply() {
      let responseCode = null
      while (true) {
        let lineEnd = responseBuffer.indexOf('\r\n')
        while (lineEnd < 0) {
          const { value, done } = await reader.read()
          if (done) throw new Error('SMTP_CONNECTION_CLOSED')
          responseBuffer += decoder.decode(value, { stream: true })
          if (responseBuffer.length > 16 * 1024) throw new Error('SMTP_REPLY_TOO_LARGE')
          lineEnd = responseBuffer.indexOf('\r\n')
        }

        const line = responseBuffer.slice(0, lineEnd)
        responseBuffer = responseBuffer.slice(lineEnd + 2)
        if (!/^\d{3}[ -]/.test(line)) throw new Error('SMTP_REPLY_INVALID')
        const lineCode = Number(line.slice(0, 3))
        if (responseCode !== null && responseCode !== lineCode) throw new Error('SMTP_REPLY_INVALID')
        responseCode = lineCode
        if (line[3] === ' ') return responseCode
      }
    }

    async function expectReply(allowedCodes) {
      const codeReceived = await readReply()
      if (!allowedCodes.includes(codeReceived)) throw new Error('SMTP_COMMAND_REJECTED')
    }

    async function command(value, allowedCodes) {
      await writer.write(encoder.encode(`${value}\r\n`))
      await expectReply(allowedCodes)
    }

    try {
      const implicitTls = config.port === 465
      attachSocket(await connect(
        { hostname: config.host, port: config.port },
        { secureTransport: implicitTls ? 'on' : 'starttls' },
      ))
      timeoutId = setTimeout(() => { void closeQuietly(socket) }, SMTP_TIMEOUT_MS)

      await expectReply([220])
      if (!implicitTls) {
        await command('EHLO starburst-recorder.invalid', [250])
        await command('STARTTLS', [220])

        releaseLockQuietly(reader)
        releaseLockQuietly(writer)
        attachSocket(socket.startTls())
      }

      await command('EHLO starburst-recorder.invalid', [250])
      await command('AUTH LOGIN', [334])
      await command(base64Utf8(config.username, encoder), [334])
      await command(base64Utf8(config.password, encoder), [235])
      await command(`MAIL FROM:<${config.from}>`, [250])
      await command(`RCPT TO:<${to}>`, [250, 251])
      await command('DATA', [354])

      const message = otpMessage({ from: config.from, to, code, expiresAt }, encoder)
        .split('\r\n')
        .map((line) => line.startsWith('.') ? `.${line}` : line)
        .join('\r\n')
      await writer.write(encoder.encode(`${message}\r\n.\r\n`))
      await expectReply([250])
    } catch {
      throw new Error('OTP_EMAIL_DELIVERY_FAILED')
    } finally {
      clearTimeout(timeoutId)
      releaseLockQuietly(reader)
      releaseLockQuietly(writer)
      await closeQuietly(socket)
    }
  }
}
