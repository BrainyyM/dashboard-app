import nodemailer from 'nodemailer'
import { isEmail, validateContact } from '../shared/contact.js'

const MAX_BODY_BYTES = 32 * 1024
const RATE_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT = 5

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function readMailConfig(env) {
  const host = env.SMTP_HOST?.trim()
  const port = Number(env.SMTP_PORT || 587)
  const from = env.CONTACT_FROM?.trim()
  const to = env.CONTACT_TO?.trim()
  const secure = env.SMTP_SECURE === undefined ? port === 465 : env.SMTP_SECURE === 'true'
  const requireTLS = env.SMTP_REQUIRE_TLS !== 'false'
  const localHost = ['localhost', '127.0.0.1', '::1'].includes(host)

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !isEmail(from) || !isEmail(to) ||
      (env.SMTP_SECURE !== undefined && !['true', 'false'].includes(env.SMTP_SECURE)) ||
      (env.SMTP_REQUIRE_TLS !== undefined && !['true', 'false'].includes(env.SMTP_REQUIRE_TLS)) ||
      Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASS) ||
      (!secure && !requireTLS && (!localHost || env.NODE_ENV === 'production'))) {
    throw new Error('Invalid contact mail configuration')
  }

  return {
    from,
    to,
    transport: {
      host,
      port,
      secure,
      requireTLS,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      disableFileAccess: true,
      disableUrlAccess: true,
      tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    },
  }
}

async function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    throw new RequestError(415, 'Send the form as JSON.')
  }
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
    throw new RequestError(413, 'Your message is too large.')
  }

  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new RequestError(413, 'Your message is too large.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'The form data could not be read. Please try again.')
  }
}

function reply(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  res.end(JSON.stringify(body))
}

function sameOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  if (!req.headers.origin) return true
  try {
    const origin = new URL(req.headers.origin)
    return ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host
  } catch {
    return false
  }
}

export function createContactHandler({ env = process.env, createTransport = nodemailer.createTransport, logger = console, now = Date.now } = {}) {
  const attempts = new Map()
  let mail

  return async function contactHandler(req, res) {
    if (req.method !== 'POST') {
      reply(res, 405, { error: 'Use POST to send a message.' }, { Allow: 'POST' })
      return
    }
    if (!sameOrigin(req)) {
      reply(res, 403, { error: 'Please send your message from the contact form on this website.' })
      return
    }

    const time = now()
    for (const [key, entry] of attempts) {
      if (entry.resetAt <= time) attempts.delete(key)
    }
    // Use the socket address, never an untrusted forwarded header.
    const ip = req.socket.remoteAddress || 'unknown'
    const entry = attempts.get(ip) || { count: 0, resetAt: time + RATE_WINDOW_MS }
    if (entry.count >= RATE_LIMIT || (!attempts.has(ip) && attempts.size >= 10_000)) {
      reply(res, 429, { error: 'Too many attempts. Please wait a few minutes before trying again.' }, {
        'Retry-After': String(Math.max(1, Math.ceil((entry.resetAt - time) / 1000))),
      })
      return
    }
    entry.count += 1
    attempts.set(ip, entry)

    try {
      const input = await readJson(req)
      const { data, errors } = validateContact(input)
      if (Object.keys(errors).length) {
        reply(res, 400, { error: 'Please check the highlighted fields.', errors })
        return
      }

      if (!mail) {
        try {
          const config = readMailConfig(env)
          mail = { ...config, transporter: createTransport(config.transport) }
        } catch {
          // Never log SMTP configuration, credentials, addresses, or message contents.
          logger.error('Contact delivery is unavailable: check server mail configuration.')
          reply(res, 503, { error: 'Message delivery is temporarily unavailable. Please try again later or email us directly.' })
          return
        }
      }

      const result = await mail.transporter.sendMail({
        from: { name: 'Northstar contact form', address: mail.from },
        to: mail.to,
        envelope: { from: mail.from, to: [mail.to] },
        replyTo: { name: data.name, address: data.email },
        subject: `[Northstar] ${data.topic}`,
        text: `Name: ${data.name}\nEmail: ${data.email}\nTopic: ${data.topic}\n\n${data.message}`,
        disableFileAccess: true,
        disableUrlAccess: true,
      })

      if (!result.accepted?.some((address) => address.toLowerCase() === mail.to.toLowerCase())) {
        throw new Error('Recipient was not accepted')
      }
      reply(res, 200, { ok: true })
    } catch (error) {
      if (error instanceof RequestError) {
        reply(res, error.status, { error: error.message })
        return
      }
      logger.error('Contact delivery failed; check the SMTP provider and server connectivity.')
      reply(res, 502, { error: 'We couldn’t confirm your message was sent. Please try again later or email us directly.' })
    }
  }
}
