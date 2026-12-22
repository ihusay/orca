// HTTP plumbing for Ultraplan routes: the reader shell, strict headers and bounded JSON bodies.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { UltraplanError } from './ultraplan-store'
import type { LiveSelection } from './ultraplan-live'
import { ULTRAPLAN_READER_SCRIPT } from './ultraplan-reader-script'
import { ULTRAPLAN_READER_STYLE } from './ultraplan-reader-style'

// Fits the largest comment (8000 + 4000 characters) even when every character is escaped.
const MAX_BODY_BYTES = 128 * 1024
export const CLIENT_ID = /^[A-Za-z0-9_-]{8,64}$/

export const READER_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

export const READER_ASSETS = {
  'reader.js': ['text/javascript; charset=utf-8', ULTRAPLAN_READER_SCRIPT],
  'reader.css': ['text/css; charset=utf-8', ULTRAPLAN_READER_STYLE]
} as const

export const READER_SHELL = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="same-origin">
<meta name="robots" content="noindex, nofollow">
<title>Ultraplan</title>
<link rel="preload" href="font.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="reader.css">
</head>
<body>
<div id="app"><p class="up-loading">Loading plan&hellip;</p></div>
<script src="reader.js"></script>
</body>
</html>
`

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function readJson(
  request: IncomingMessage,
  response: ServerResponse
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8')
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      // The unread rest of the body must not be parsed as the next request on a kept-alive socket.
      response.setHeader('Connection', 'close')
      response.once('finish', () => request.destroy())
      throw new UltraplanError(413, 'Request is too large.')
    }
    chunks.push(buffer)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new UltraplanError(400, 'Invalid JSON.')
  }
  if (!isRecord(parsed)) {
    throw new UltraplanError(400, 'Invalid request.')
  }
  return parsed
}

export function reply(response: ServerResponse, status: number, body: unknown): void {
  if (response.headersSent) {
    response.destroy()
    return
  }
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.writeHead(status).end(JSON.stringify(body))
}

export function sendText(
  response: ServerResponse,
  type: string,
  body: string,
  head: boolean
): void {
  const bytes = Buffer.from(body, 'utf8')
  response.setHeader('Content-Type', type)
  response.setHeader('Content-Length', bytes.length)
  response.writeHead(200)
  response.end(head ? undefined : bytes)
}

export function firstHeader(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  return raw?.split(',')[0].trim() || undefined
}

/** Refuse browser writes from other origins, including opaque ones such as sandboxed previews. */
export function isSameOrigin(request: IncomingMessage, publicBase: URL | undefined): boolean {
  const site = firstHeader(request.headers['sec-fetch-site'])
  if (site !== undefined) {
    return site === 'same-origin'
  }
  const origin = request.headers.origin
  if (origin === undefined) {
    return true
  }
  const host = firstHeader(request.headers['x-forwarded-host']) ?? request.headers.host
  const scheme =
    firstHeader(request.headers['x-forwarded-proto']) ??
    ('encrypted' in request.socket && request.socket.encrypted ? 'https' : 'http')
  try {
    const actual = new URL(origin).origin
    return actual === publicBase?.origin || actual === new URL(`${scheme}://${host}`).origin
  } catch {
    return false
  }
}

/** The client address: a local reverse proxy's right-most forwarded entry, else the socket peer. */
export function clientAddress(request: IncomingMessage): string {
  const peer = request.socket.remoteAddress ?? 'unknown'
  if (!/^(?:127\.|::1$|::ffff:127\.)/.test(peer)) {
    return peer
  }
  const forwarded = request.headers['x-forwarded-for']
  const entries = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '')).split(',')
  return entries.at(-1)?.trim() || peer
}

/** Sliding one-minute limits; the least recently used keys are evicted first. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>()

  constructor(private readonly maxKeys = 2000) {}

  allow(key: string, perMinute: number): boolean {
    const now = Date.now()
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < 60_000)
    this.hits.delete(key)
    const allowed = recent.length < perMinute
    if (allowed) {
      recent.push(now)
    }
    this.hits.set(key, recent)
    if (this.hits.size > this.maxKeys) {
      this.hits.delete(this.hits.keys().next().value!)
    }
    return allowed
  }
}

export function frameNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function parseSelection(
  value: unknown,
  blockIds: ReadonlySet<string>
): LiveSelection | null {
  if (!isRecord(value)) {
    return null
  }
  const { startBlock, endBlock, startOffset, endOffset } = value
  if (
    typeof startBlock !== 'string' ||
    typeof endBlock !== 'string' ||
    !blockIds.has(startBlock) ||
    !blockIds.has(endBlock) ||
    typeof startOffset !== 'number' ||
    typeof endOffset !== 'number' ||
    !Number.isSafeInteger(startOffset) ||
    !Number.isSafeInteger(endOffset) ||
    startOffset < 0 ||
    endOffset < 0
  ) {
    return null
  }
  return {
    startBlock,
    endBlock,
    startOffset,
    endOffset
  }
}
