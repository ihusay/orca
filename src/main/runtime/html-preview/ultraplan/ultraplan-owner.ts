// Comment ownership: an HttpOnly cookie names each reader's session, and comments store only its hash.
import { createHash, randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ULTRAPLAN_ROUTE,
  type UltraplanComment,
  type UltraplanDocument
} from '#shared/file-preview/ultraplan-contract'
import { firstHeader } from './ultraplan-http'

const COOKIE = 'orca_ultraplan_session'
const SESSION = /^[A-Za-z0-9_-]{43}$/
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60

/** The reader session named by the request's cookie, if it carries a well-formed one. */
export function readSession(request: IncomingMessage): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=')
    if (name === COOKIE && value && SESSION.test(value)) {
      return value
    }
  }
  return undefined
}

/**
 * Return the reader's session, issuing a cookie when it has none. The cookie covers every review on
 * this server (so all rounds of a plan know their author) and is HttpOnly. It is SameSite=Lax, not Strict: opening the link from another
 * site must send it, or the reader would get a new session and lose their own comments. Writes are
 * same-origin checked.
 */
export function ensureSession(
  request: IncomingMessage,
  response: ServerResponse,
  route: string
): string {
  const existing = readSession(request)
  if (existing) {
    return existing
  }
  const session = randomBytes(32).toString('base64url')
  const path = (request.url ?? '').split('?')[0]
  const prefix = path.endsWith(route) ? path.slice(0, path.length - route.length) : '/'
  const proto =
    firstHeader(request.headers['x-forwarded-proto']) ??
    ('encrypted' in request.socket && request.socket.encrypted ? 'https' : 'http')
  const attributes = [
    `${COOKIE}=${session}`,
    `Path=${prefix}${ULTRAPLAN_ROUTE}/`,
    `Max-Age=${ONE_YEAR_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax'
  ]
  if (proto === 'https') {
    attributes.push('Secure')
  }
  response.setHeader('Set-Cookie', attributes.join('; '))
  return session
}

export function ownerOf(session: string): string {
  return createHash('sha256').update(`ultraplan-owner\0${session}`).digest('hex')
}

/** A comment as readers see it: never the owner hash, but flagged when `session` wrote it. */
export function publicComment(comment: UltraplanComment, session?: string): UltraplanComment {
  const { owner, mine: _mine, ...rest } = comment
  return session && owner && owner === ownerOf(session) ? { ...rest, mine: true } : rest
}

export function publicDocument(document: UltraplanDocument, session?: string): UltraplanDocument {
  return {
    ...document,
    comments: document.comments.map((comment) => publicComment(comment, session))
  }
}
