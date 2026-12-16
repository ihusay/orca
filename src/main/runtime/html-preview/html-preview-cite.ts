import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { hasErrorCode } from '#shared/errors/errno-code'
import { isHostedHtmlPath } from '#shared/file-preview/html-host'
import { isPlainRecord as isRecord } from '#shared/validation/plain-record'
import { CITE_CLIENT_SCRIPT } from './html-preview-cite-script'
import { openPreviewFile, type PreviewFiles } from './html-preview-path'

export const CITE_ROUTE = '__cite'

const MAX_BODY_BYTES = 64 * 1024
const MAX_COMMENTS = 500
const MAX_TEXT = 8000

type CiteComment = {
  id: string
  text: string
  comment: string
  anchor: { start: number; exact: string; before: string; after: string }
  createdAt: string
  updatedAt: string
}

type CiteFile = { version: 1; page: string; comments: CiteComment[] }

// Saving rewrites the whole file, so one holding anything else is refused, never replaced.
function hasOnly(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).every((key) => keys.includes(key))
}

const writeQueues = new Map<string, Promise<unknown>>()

export function commentFileName(page: string): string {
  return `${page}.comment.json`
}

function text(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.length <= max ? value : undefined
}

function integer(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function parseComment(value: unknown, now: string): CiteComment | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const anchor = isRecord(value.anchor) ? value.anchor : {}
  const id = text(value.id, 80)
  const quote = text(value.text, MAX_TEXT)
  const comment = text(value.comment, MAX_TEXT)
  const start = integer(anchor.start)
  const exact = text(anchor.exact, MAX_TEXT)
  const before = text(anchor.before, 200)
  const after = text(anchor.after, 200)
  if (
    !id ||
    !/^[\w-]+$/.test(id) ||
    !quote?.trim() ||
    comment === undefined ||
    start === undefined ||
    !exact ||
    before === undefined ||
    after === undefined
  ) {
    return undefined
  }
  return {
    id,
    text: quote,
    comment,
    anchor: { start, exact, before, after },
    createdAt: now,
    updatedAt: now
  }
}

// A page may only be commented when the link serves it, and its sidecar stays beside it.
async function pagePath(files: PreviewFiles, page: unknown): Promise<string | undefined> {
  if (typeof page !== 'string' || !isHostedHtmlPath(page)) {
    return undefined
  }
  try {
    const { handle } = await openPreviewFile(files, page)
    await handle.close()
    return page
  } catch {
    return undefined
  }
}

async function sidecarPath(files: PreviewFiles, page: string): Promise<string> {
  const target = join(files.root, commentFileName(page))
  const directory = dirname(target)
  if ((await realpath(directory)) !== directory) {
    throw new Error('Comment files cannot live behind symlinks')
  }
  return target
}

async function readCiteFile(target: string, page: string): Promise<CiteFile> {
  try {
    if ((await lstat(target)).isSymbolicLink()) {
      throw new Error('Comment files cannot be symlinks')
    }
    const parsed: unknown = JSON.parse(await readFile(target, 'utf8'))
    if (
      !isRecord(parsed) ||
      parsed.version !== 1 ||
      typeof parsed.page !== 'string' ||
      !Array.isArray(parsed.comments) ||
      !hasOnly(parsed, ['version', 'page', 'comments'])
    ) {
      throw new Error('Not a comment file')
    }
    const comments = parsed.comments.map((item: unknown): CiteComment => {
      const comment =
        isRecord(item) &&
        hasOnly(item, ['id', 'text', 'comment', 'anchor', 'createdAt', 'updatedAt']) &&
        isRecord(item.anchor) &&
        hasOnly(item.anchor, ['start', 'exact', 'before', 'after']) &&
        parseComment(item, text(item.updatedAt, 64) ?? '')
      if (!comment) {
        throw new Error('Unknown comment in the comment file')
      }
      return { ...comment, createdAt: text(item.createdAt, 64) ?? comment.createdAt }
    })
    return { version: 1, page, comments }
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return { version: 1, page, comments: [] }
    }
    throw error
  }
}

async function writeCiteFile(target: string, file: CiteFile): Promise<void> {
  const temp = `${target}.${randomBytes(6).toString('hex')}.tmp`
  await mkdir(dirname(target), { recursive: true })
  try {
    await writeFile(temp, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
    await rename(temp, target)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

function serialized<T>(key: string, task: () => Promise<T>): Promise<T> {
  const next = (writeQueues.get(key) ?? Promise.resolve()).then(task, task)
  const settled = next.catch(() => undefined)
  writeQueues.set(key, settled)
  void settled.then(() => {
    if (writeQueues.get(key) === settled) {
      writeQueues.delete(key)
    }
  })
  return next
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8')
    size += buf.length
    if (size > MAX_BODY_BYTES) {
      throw new Error('Comment is too large')
    }
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.setHeader('Access-Control-Allow-Origin', 'null')
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.writeHead(status).end(JSON.stringify(body))
}

export async function handleCite(
  files: PreviewFiles,
  request: IncomingMessage,
  response: ServerResponse,
  search: URLSearchParams
): Promise<void> {
  if (!files.cite) {
    reply(response, 404, { error: 'Comments are not enabled for this link' })
    return
  }
  try {
    if (request.method === 'GET') {
      const page = await pagePath(files, search.get('page'))
      if (!page) {
        reply(response, 404, { error: 'Unknown page' })
        return
      }
      reply(response, 200, await readCiteFile(await sidecarPath(files, page), page))
      return
    }
    const rawBody = await readBody(request)
    if (!isRecord(rawBody)) {
      reply(response, 400, { error: 'Invalid comment request' })
      return
    }
    const body = rawBody
    const page = await pagePath(files, body.page)
    if (!page || (body.op !== 'save' && body.op !== 'delete')) {
      reply(response, 400, { error: 'Invalid comment request' })
      return
    }
    const target = await sidecarPath(files, page)
    const now = new Date().toISOString()
    const result = await serialized(target, async () => {
      const file = await readCiteFile(target, page)
      if (body.op === 'delete') {
        const id = text(body.id, 80)
        const kept = file.comments.filter((item) => item.id !== id)
        if (kept.length === file.comments.length) {
          return file
        }
        file.comments = kept
      } else {
        const next = parseComment(body.comment, now)
        if (!next) {
          return undefined
        }
        const index = file.comments.findIndex((item) => item.id === next.id)
        if (index === -1 && file.comments.length >= MAX_COMMENTS) {
          return undefined
        }
        if (index === -1) {
          file.comments.push(next)
        } else {
          file.comments[index] = { ...next, createdAt: file.comments[index].createdAt }
        }
      }
      await writeCiteFile(target, file)
      return file
    })
    if (result) {
      reply(response, 200, result)
    } else {
      reply(response, 400, { error: 'Invalid comment' })
    }
  } catch {
    if (!response.headersSent) {
      reply(response, 400, { error: 'Could not save the comment' })
    }
  }
}

function inlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

// Adds the comment tool to a served page; a page that never closes <body> still gets it.
export function injectCite(html: Buffer, endpoint: string, page: string): Buffer {
  const script = `window.__ORCA_CITE__=${inlineJson({ endpoint, page })};${CITE_CLIENT_SCRIPT}`
  // XHTML is parsed as XML, where a bare `&&` or `<` in the script breaks the page.
  const xhtml = /\.xhtml$/i.test(page)
  const tag = xhtml
    ? `<script>//<![CDATA[\n${script}\n//]]></script>`
    : `<script>${script}</script>`
  const source = html.toString('utf8')
  let close = -1
  for (const match of source.matchAll(/<\/body\s*>/gi)) {
    close = match.index
  }
  // Text after the root element breaks an XML page; one without </body> has nothing to comment on.
  if (close === -1 && xhtml) {
    return html
  }
  const merged =
    close === -1 ? `${source}\n${tag}` : `${source.slice(0, close)}${tag}${source.slice(close)}`
  return Buffer.from(merged, 'utf8')
}
