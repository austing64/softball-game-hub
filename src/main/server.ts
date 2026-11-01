import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { readFile } from 'fs/promises'
import { networkInterfaces } from 'os'
import { extname, join, normalize } from 'path'

/**
 * A small web server so a phone on the same Wi-Fi can play.
 *
 * It serves the very same renderer bundle the desktop window loads, and exposes the very same
 * handler table at /api/<channel>. The phone is not a second app — it is the same app, reaching
 * the same database, over HTTP instead of IPC.
 *
 * This binds to the local network with no authentication. That is fine for a home Wi-Fi and
 * emphatically not fine on a network you don't trust — anyone who can reach the port can edit
 * your league.
 */

// SOFTBALL_PORT moves it, so a test copy can run beside the real app.
const PORT = Number(process.env.SOFTBALL_PORT) || 3000

let server: Server | null = null
let address: string | null = null

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

/** The machine's address on the local network — what you type into the phone. */
export function lanAddress(): string | null {
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      // IPv4, not loopback, not a virtual adapter's link-local address.
      if (entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) {
        return entry.address
      }
    }
  }
  return null
}

export function phoneUrl(): string | null {
  return address
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      // Nothing we accept is anywhere near this big; refuse to buffer a flood.
      if (data.length > 5_000_000) reject(new Error('Request too large'))
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload)
  })
  res.end(payload)
}

/**
 * Start the server. `call` is injected rather than imported so this module stays free of the
 * handler table — which imports this one, for the phone URL.
 */
export function startServer(
  rendererDir: string,
  call: (channel: string, args: unknown[]) => unknown
): string | null {
  if (server) return address

  server = createServer((req, res) => {
    void handle(req, res, rendererDir, call)
  })

  server.on('error', (err) => {
    console.error('[server] could not start:', err.message)
    server = null
    address = null
  })

  // 0.0.0.0 so the phone can reach it, not just this machine.
  server.listen(PORT, '0.0.0.0', () => {
    const ip = lanAddress()
    address = ip ? `http://${ip}:${PORT}` : null
    console.log(`[server] phone access: ${address ?? 'no network interface found'}`)
  })

  return address
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  rendererDir: string,
  call: (channel: string, args: unknown[]) => unknown
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')

  if (url.pathname.startsWith('/api/')) {
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Use POST' })

    const channel = decodeURIComponent(url.pathname.slice('/api/'.length))
    try {
      const raw = await readBody(req)
      const { args } = raw ? (JSON.parse(raw) as { args?: unknown[] }) : { args: [] }
      const data = call(channel, args ?? [])
      // Handlers are synchronous today, but awaiting keeps the door open.
      return json(res, 200, { ok: true, data: await Promise.resolve(data) })
    } catch (err) {
      return json(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      })
    }
  }

  // Everything else is the app itself. The router is hash-based, so any path that isn't a real
  // file is just index.html.
  const requested = url.pathname === '/' ? '/index.html' : url.pathname
  const safe = normalize(requested).replace(/^(\.\.[/\\])+/, '')
  const file = join(rendererDir, safe)

  try {
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    try {
      const index = await readFile(join(rendererDir, 'index.html'))
      res.writeHead(200, { 'Content-Type': MIME['.html'] })
      res.end(index)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  }
}

export function stopServer(): void {
  server?.close()
  server = null
  address = null
}
