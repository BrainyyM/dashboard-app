import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createContactHandler } from './contact.js'

const defaultDist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist')
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

export function createAppServer({ distDirectory = defaultDist, ...contactOptions } = {}) {
  const contact = createContactHandler(contactOptions)
  const root = resolve(distDirectory)
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    let pathname
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      if (pathname.includes('\0')) throw new Error('Invalid path')
    } catch {
      res.writeHead(400).end('Bad request')
      return
    }

    if (pathname === '/api/contact') {
      await contact(req, res)
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed')
      return
    }

    const file = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`)
    if (!file.startsWith(`${root}${sep}`) || pathname.split('/').some((part) => part.startsWith('.'))) {
      res.writeHead(404).end('Not found')
      return
    }
    try {
      const body = await readFile(file)
      res.writeHead(200, {
        'Content-Type': contentTypes[extname(file)] || 'application/octet-stream',
        'Content-Length': body.length,
        'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      })
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch (error) {
      const status = ['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code) ? 404 : 500
      res.writeHead(status).end(status === 404 ? 'Not found' : 'Unable to load this page')
    }
  })
  server.requestTimeout = 15_000
  server.headersTimeout = 10_000
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535')
  }
  const server = createAppServer()
  server.listen(port, process.env.HOST || '0.0.0.0', () => {
    console.log(`Northstar is listening on port ${port}`)
  })
}
