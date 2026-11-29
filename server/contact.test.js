import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request as httpRequest } from 'node:http'
import { createServer as createSmtpServer } from 'node:net'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAppServer } from './index.js'
import { readMailConfig } from './contact.js'
import { isEmail, limits, validateContact } from '../shared/contact.js'

const valid = { name: 'Jane Smith', email: 'jane@example.net', topic: 'General inquiry', message: 'Hello from the contact form.' }
const env = {
  SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_USER: 'test-user', SMTP_PASS: 'test-password',
  CONTACT_FROM: 'contact@example.com', CONTACT_TO: 'team@example.com',
}

async function startApi(t, options = {}) {
  const messages = []
  const logs = []
  const server = createAppServer({
    env,
    logger: { error: (...args) => logs.push(args.join(' ')) },
    createTransport: () => ({ sendMail: async (mail) => {
      messages.push(mail)
      return { accepted: [env.CONTACT_TO] }
    } }),
    ...options,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => {
    server.close(resolve)
    server.closeAllConnections()
  }))
  const base = `http://127.0.0.1:${server.address().port}`
  const post = (body = valid, init = {}) => fetch(`${base}/api/contact`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...init,
  })
  return { base, post, messages, logs }
}

test('validation trims fields and accepts supported topics and multiline text', () => {
  const result = validateContact({ ...valid, name: '  Jane Smith  ', message: '  Hello\nworld.  ' })
  assert.deepEqual(result.errors, {})
  assert.equal(result.data.name, 'Jane Smith')
  assert.equal(result.data.message, 'Hello\nworld.')
  assert.equal(isEmail('jane+contact@example.co.uk'), true)
})

test('validation rejects missing fields, wrong types, lists, control characters and length overflow', () => {
  for (const input of [null, [], {}, 'text', { name: {}, email: 12, topic: [], message: false }]) {
    assert.deepEqual(Object.keys(validateContact(input).errors), ['name', 'email', 'topic', 'message'])
  }
  for (const [field, value] of [
    ['name', '   '], ['name', 'x'.repeat(limits.name + 1)], ['name', 'Jane\r\nBcc: other@example.com'],
    ['email', 'a@example.com,b@example.com'], ['email', 'a\r\n@example.com'], ['email', 'a..b@example.com'],
    ['email', 'x'.repeat(65) + '@example.com'], ['email', 'Person <a@example.com>'],
    ['topic', 'Unlisted topic'], ['message', '\n  '], ['message', 'x'.repeat(limits.message + 1)], ['message', 'Hi\0there'],
  ]) {
    assert.ok(validateContact({ ...valid, [field]: value }).errors[field], `${field}: ${JSON.stringify(value).slice(0, 80)}`)
  }
  assert.deepEqual(validateContact({ ...valid, name: 'x'.repeat(limits.name), message: 'x'.repeat(limits.message) }).errors, {})
})

test('SMTP configuration requires fixed mailboxes and paired credentials with TLS by default', () => {
  const config = readMailConfig(env)
  assert.equal(config.transport.requireTLS, true)
  assert.equal(config.transport.secure, false)
  assert.deepEqual(config.transport.auth, { user: env.SMTP_USER, pass: env.SMTP_PASS })
  assert.equal(readMailConfig({ ...env, SMTP_PORT: '465' }).transport.secure, true)
  assert.equal(readMailConfig({ ...env, SMTP_USER: '', SMTP_PASS: '' }).transport.auth, undefined)
  for (const overrides of [
    { SMTP_HOST: '' }, { SMTP_PORT: 'bad' }, { SMTP_PORT: '0' }, { SMTP_PORT: '65536' },
    { SMTP_SECURE: 'yes' }, { SMTP_REQUIRE_TLS: 'no' }, { CONTACT_FROM: 'a@example.com\r\nBcc: b@example.com' },
    { CONTACT_TO: 'a@example.com,b@example.com' }, { SMTP_PASS: '' }, { SMTP_USER: '' },
    { SMTP_REQUIRE_TLS: 'false' },
    { SMTP_HOST: 'localhost', SMTP_REQUIRE_TLS: 'false', NODE_ENV: 'production' },
  ]) {
    assert.throws(() => readMailConfig({ ...env, ...overrides }))
  }
})

test('HTTP success waits for SMTP acceptance and uses only configured sender/recipient', async (t) => {
  let release
  let captured
  let notifyStarted
  const started = new Promise((resolve) => { notifyStarted = resolve })
  const { post } = await startApi(t, { createTransport: () => ({ sendMail: (mail) => {
    captured = mail
    notifyStarted()
    return new Promise((resolve) => { release = resolve })
  } }) })
  let finished = false
  const pending = post({ ...valid, to: 'attacker@example.com', from: 'spoof@example.com' }).then((response) => {
    finished = true
    return response
  })
  await started
  assert.equal(finished, false)
  assert.deepEqual(captured.from, { name: 'Northstar contact form', address: env.CONTACT_FROM })
  assert.equal(captured.to, env.CONTACT_TO)
  assert.deepEqual(captured.envelope, { from: env.CONTACT_FROM, to: [env.CONTACT_TO] })
  assert.deepEqual(captured.replyTo, { name: valid.name, address: valid.email })
  assert.match(captured.text, /Hello from the contact form/)
  assert.equal(captured.html, undefined)
  release({ accepted: [env.CONTACT_TO] })
  const response = await pending
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { ok: true })
})

test('invalid fields are rejected before creating a mail transport', async (t) => {
  const { post } = await startApi(t, { createTransport: () => assert.fail('must not send invalid data') })
  const response = await post({ ...valid, name: ' ', topic: 'Spam' })
  assert.equal(response.status, 400)
  assert.deepEqual(Object.keys((await response.json()).errors), ['name', 'topic'])
})

test('method, origin, content type, malformed JSON and oversized bodies are rejected', async (t) => {
  const { base, post, messages } = await startApi(t)
  const method = await fetch(`${base}/api/contact`)
  assert.equal(method.status, 405)
  assert.equal(method.headers.get('allow'), 'POST')
  assert.equal((await post(valid, { headers: { 'Content-Type': 'application/json', Origin: 'https://foreign.example' } })).status, 403)
  assert.equal((await post(valid, { headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
  assert.equal((await post(valid, { headers: { 'Content-Type': 'text/plain' } })).status, 415)
  assert.equal((await post(valid, { body: '{' })).status, 400)
  assert.equal((await post(valid, { body: 'x'.repeat(33 * 1024) })).status, 413)
  assert.equal(messages.length, 0)
})

test('chunked oversized requests return a JSON error rather than resetting the connection', async (t) => {
  const { base, messages } = await startApi(t)
  const response = await new Promise((resolve, reject) => {
    const req = httpRequest(`${base}/api/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }))
    })
    req.on('error', reject)
    req.write('x'.repeat(20 * 1024))
    req.end('x'.repeat(20 * 1024))
  })
  assert.equal(response.status, 413)
  assert.match(response.body.error, /too large/)
  assert.equal(messages.length, 0)
})

test('missing configuration fails honestly without exposing configuration', async (t) => {
  const { post, logs } = await startApi(t, { env: {}, createTransport: () => assert.fail('invalid config') })
  const response = await post()
  assert.equal(response.status, 503)
  assert.match((await response.json()).error, /temporarily unavailable/)
  assert.equal(logs.length, 1)
})

test('SMTP failure and an unaccepted recipient never report success or leak provider details', async (t) => {
  for (const sendMail of [
    async () => { throw new Error('private-provider-detail test-password jane@example.net') },
    async () => ({ accepted: [], rejected: [env.CONTACT_TO] }),
    async () => ({ accepted: ['someone-else@example.com'] }),
  ]) {
    const { post, logs } = await startApi(t, { createTransport: () => ({ sendMail }) })
    const response = await post()
    assert.equal(response.status, 502)
    assert.doesNotMatch(JSON.stringify(await response.json()) + logs.join(' '), /private-provider-detail|test-password|jane@example.net/)
  }
})

test('same-origin requests work and per-peer rate limiting expires without trusting forwarded headers', async (t) => {
  let time = 1000
  const { base, post, messages } = await startApi(t, { now: () => time })
  for (let index = 0; index < 5; index += 1) {
    assert.equal((await post(valid, { headers: { 'Content-Type': 'application/json', Origin: base } })).status, 200)
  }
  const blocked = await post(valid, { headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' } })
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get('retry-after'), '600')
  assert.equal(messages.length, 5)
  time += 10 * 60 * 1000
  assert.equal((await post()).status, 200)
})

async function startSmtp(t, rejectMessage = false) {
  const received = []
  const sockets = new Set()
  const server = createSmtpServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
    socket.setEncoding('utf8')
    socket.write('220 local.test ESMTP\r\n')
    let buffer = ''
    let data = null
    const envelope = []
    socket.on('data', (chunk) => {
      buffer += chunk
      let end
      while ((end = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (data !== null) {
          if (line === '.') {
            received.push({ envelope: [...envelope], source: data.join('\r\n') })
            data = null
            socket.write(rejectMessage ? '550 Message rejected\r\n' : '250 Message accepted\r\n')
          } else {
            data.push(line.replace(/^\.\./, '.'))
          }
        } else if (/^(EHLO|HELO)\b/.test(line)) socket.write('250-local.test\r\n250 8BITMIME\r\n')
        else if (/^(MAIL FROM|RCPT TO):/.test(line)) { envelope.push(line); socket.write('250 OK\r\n') }
        else if (line === 'DATA') { data = []; socket.write('354 End with a dot\r\n') }
        else if (line === 'QUIT') socket.end('221 Bye\r\n')
        else socket.write('250 OK\r\n')
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => {
    for (const socket of sockets) socket.destroy()
    server.close(resolve)
  }))
  return { received, port: server.address().port }
}

test('real HTTP → Nodemailer → local SMTP round trip delivers the message with Reply-To', async (t) => {
  const smtp = await startSmtp(t)
  const { post } = await startApi(t, {
    env: { ...env, SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_USER: '', SMTP_PASS: '', SMTP_SECURE: 'false', SMTP_REQUIRE_TLS: 'false', NODE_ENV: 'test' },
    createTransport: undefined,
  })
  assert.equal((await post()).status, 200)
  assert.equal(smtp.received.length, 1)
  const { source, envelope } = smtp.received[0]
  assert.deepEqual(envelope, ['MAIL FROM:<contact@example.com>', 'RCPT TO:<team@example.com>'])
  assert.match(source, /Reply-To: Jane Smith <jane@example.net>/)
  assert.match(source, /Subject: \[Northstar\] General inquiry/)
  assert.match(source, /Hello from the contact form\./)
})

test('a real SMTP rejection returns an honest delivery failure', async (t) => {
  const smtp = await startSmtp(t, true)
  const { post } = await startApi(t, {
    env: { ...env, SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_USER: '', SMTP_PASS: '', SMTP_SECURE: 'false', SMTP_REQUIRE_TLS: 'false', NODE_ENV: 'test' },
    createTransport: undefined,
  })
  assert.equal((await post()).status, 502)
})

test('production server serves the built site and assets without exposing server files or dotfiles', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'northstar-static-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  await mkdir(join(directory, 'assets'))
  await writeFile(join(directory, 'index.html'), '<h1>Northstar</h1>')
  await writeFile(join(directory, 'assets', 'app-hash.js'), 'console.log("app")')
  await writeFile(join(directory, '.env'), 'PRIVATE=secret')
  const { base } = await startApi(t, { distDirectory: directory })
  assert.equal(await (await fetch(base)).text(), '<h1>Northstar</h1>')
  const asset = await fetch(`${base}/assets/app-hash.js`)
  assert.match(asset.headers.get('content-type'), /javascript/)
  assert.match(asset.headers.get('cache-control'), /immutable/)
  assert.equal((await fetch(base, { method: 'HEAD' })).status, 200)
  for (const path of ['/.env', '/server/contact.js', '/api/missing', '/%2e%2e%2fpackage.json']) {
    assert.equal((await fetch(`${base}${path}`)).status, 404, path)
  }
  assert.equal((await fetch(`${base}/%ZZ`)).status, 400)
})
