import type { IncomingMessage, ServerResponse } from 'node:http'
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isHostedHtmlPath } from '../../../shared/file-preview/html-host'
import { CITE_CLIENT_SCRIPT } from './html-preview-cite-script'
import { safePreviewPath, type PreviewFiles } from './html-preview-path'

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasErrorCode(error: unknown, code: string): boolean {
  return isRecord(error) && error.code === code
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
function pagePath(files: PreviewFiles, page: unknown): string | undefined {
  if (typeof page !== 'string' || !safePreviewPath(page) || !isHostedHtmlPath(page)) {
    return undefined
  }
  const served = page === files.entry || !files.assets || files.assets.has(page)
  return served ? page : undefined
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
    const rawComments = isRecord(parsed) && Array.isArray(parsed.comments) ? parsed.comments : []
    const comments: CiteComment[] = []
    for (const item of rawComments) {
      if (isRecord(item)) {
        const parsedItem = parseComment(item, text(item.updatedAt, 64) ?? '')
        if (parsedItem) {
          comments.push({
            ...parsedItem,
            createdAt: text(item.createdAt, 64) ?? parsedItem.createdAt
          })
        }
      }
    }
    return { version: 1, page, comments }
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return { version: 1, page, comments: [] }
    }
    throw error
  }
}

async function writeCiteFile(target: string, file: CiteFile): Promise<void> {
  const temp = `${target}.${process.pid}.tmp`
  await mkdir(dirname(target), { recursive: true })
  try {
    await writeFile(temp, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 })
    await rename(temp, target)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

function serialized<T>(key: string, task: () => Promise<T>): Promise<T> {
  const next = (writeQueues.get(key) ?? Promise.resolve()).then(task, task)
  writeQueues.set(
    key,
    next.catch(() => undefined)
  )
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
      const page = pagePath(files, search.get('page'))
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
    const page = pagePath(files, body.page)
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
        file.comments = file.comments.filter((item) => item.id !== id)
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
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

// Adds the comment tool to a served page; a page that never closes <body> still gets it.
export function injectCite(html: Buffer, endpoint: string, page: string): Buffer {
  const tag = `<script>window.__ORCA_CITE__=${inlineJson({ endpoint, page })};${CITE_CLIENT_SCRIPT}</script>`
  const source = html.toString('utf8')
  let close = -1
  for (const match of source.matchAll(/<\/body\s*>/gi)) {
    close = match.index
  }
  const merged =
    close === -1 ? `${source}\n${tag}` : `${source.slice(0, close)}${tag}${source.slice(close)}`
  return Buffer.from(merged, 'utf8')
}
