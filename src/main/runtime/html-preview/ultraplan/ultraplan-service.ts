// Ultraplan links are derived from the session scratch folder and review id: no registry, no TTL.
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ULTRAPLAN_ROUTE,
  type UltraplanBlock,
  type UltraplanCollectResult,
  type UltraplanPublishResult
} from '#shared/file-preview/ultraplan-contract'
import { renderDocumentHtml } from './ultraplan-document-html'
import { collectedComments } from './ultraplan-collected'
import {
  CLIENT_ID,
  RateLimiter,
  clientAddress,
  READER_ASSETS,
  READER_CSP,
  READER_SHELL,
  frameNumber,
  isRecord,
  isSameOrigin,
  parseSelection,
  readJson,
  reply,
  sendText
} from './ultraplan-http'
import { handleCommentWrite, requireLatest, type CommentContext } from './ultraplan-comment-routes'
import { fontLoader, sendFont } from './ultraplan-font'
import { ensureSession, publicDocument, readSession } from './ultraplan-owner'
import { UltraplanLive } from './ultraplan-live'
import { UltraplanError, UltraplanStore, type UltraplanLocation } from './ultraplan-store'
import { listVersions, publishRound } from './ultraplan-versions'
import { diffAgainst } from './ultraplan-diff'

export class UltraplanService {
  readonly store: UltraplanStore
  readonly live: UltraplanLive
  private readonly limits = new RateLimiter()
  private readonly blockIds = new Map<string, ReadonlySet<string>>()
  private readonly comments: CommentContext

  constructor(
    scratchRoot: () => string,
    private readonly baseUrl: () => URL | undefined,
    private readonly font: () => Promise<Buffer | null> = fontLoader(undefined)
  ) {
    this.store = new UltraplanStore(scratchRoot)
    this.live = new UltraplanLive((location) => this.store.exists(location))
    this.comments = { store: this.store, live: this.live, limits: this.limits }
  }

  urlFor(location: UltraplanLocation): string {
    const base = this.baseUrl()
    if (!base) {
      throw new Error(
        'Ultraplan reviews require an active orcad web server with a valid pairing address.'
      )
    }
    return new URL(`${ULTRAPLAN_ROUTE}/${location.folder}/${location.reviewId}/`, base).href
  }

  publish(
    folder: string,
    title: string,
    blocks: UltraplanBlock[],
    revises?: string
  ): Promise<UltraplanPublishResult> {
    return publishRound(this.store, (location) => this.urlFor(location), {
      folder,
      title,
      blocks,
      revises
    })
  }

  async collect(reviewId: string, folder?: string): Promise<UltraplanCollectResult> {
    const location = await this.store.locate(reviewId, folder)
    const document = await this.store.collect(location, (final) => {
      this.live.end(location, 'collected', { document: publicDocument(final) })
    })
    return {
      reviewId,
      url: this.urlFor(location),
      title: document.title,
      state: document.state,
      revision: document.revision,
      collectedAt: document.collectedAt ?? new Date().toISOString(),
      comments: collectedComments(document)
    }
  }

  /** Serve `<prefix>ultraplan/<folder>/<review id>/<action>`; `route` starts after the prefix. */
  handle(request: IncomingMessage, response: ServerResponse, route: string, query: string): void {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Content-Security-Policy', READER_CSP)
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    response.setHeader('Referrer-Policy', 'same-origin')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('X-Robots-Tag', 'noindex, nofollow')
    response.setHeader('X-Frame-Options', 'DENY')
    const parts = route.split('/')
    const [, folder, reviewId, action, ...rest] = parts
    if (
      parts[0] !== ULTRAPLAN_ROUTE ||
      !folder ||
      !reviewId ||
      rest.length > 0 ||
      !this.store.isLocation(folder, reviewId)
    ) {
      reply(response, 404, { error: 'Not found' })
      return
    }
    const location = { folder, reviewId }
    if (action === undefined) {
      response.writeHead(308, { Location: `${reviewId}/${query ? `?${query}` : ''}` }).end()
      return
    }
    void this.route(request, response, location, action, new URLSearchParams(query), route).catch(
      (error: unknown) => {
        if (error instanceof UltraplanError) {
          reply(response, error.status, { error: error.message })
        } else {
          reply(response, 500, { error: 'Something went wrong.' })
        }
      }
    )
  }

  private async route(
    request: IncomingMessage,
    response: ServerResponse,
    location: UltraplanLocation,
    action: string,
    search: URLSearchParams,
    route: string
  ): Promise<void> {
    const method = request.method ?? 'GET'
    const read = method === 'GET' || method === 'HEAD'
    if (!read && method !== 'POST') {
      response.writeHead(405, { Allow: 'GET, HEAD, POST' }).end()
      return
    }
    if (!read && !isSameOrigin(request, this.baseUrl())) {
      throw new UltraplanError(403, 'Cross-origin requests are not allowed.')
    }
    if (read && (action === 'reader.js' || action === 'reader.css')) {
      const [type, body] = READER_ASSETS[action]
      sendText(response, type, body, method === 'HEAD')
      return
    }
    switch (`${read ? 'GET' : 'POST'} ${action}`) {
      case 'GET ':
        // Fail before serving the shell when the review is gone.
        await this.store.read(location)
        ensureSession(request, response, route)
        sendText(response, 'text/html; charset=utf-8', READER_SHELL, method === 'HEAD')
        return
      case 'GET state': {
        const document = await this.store.read(location)
        reply(response, 200, {
          document: publicDocument(document, ensureSession(request, response, route)),
          presenter: this.live.presenterOf(location),
          frame: this.live.frameOf(location)
        })
        return
      }
      case 'GET font.woff2':
        await sendFont(response, this.font, method === 'HEAD')
        return
      case 'GET diff':
        this.admitVersionRead(location, request)
        reply(response, 200, await diffAgainst(this.store, location, search.get('against') ?? ''))
        return
      case 'GET versions':
        this.admitVersionRead(location, request)
        reply(response, 200, { versions: await listVersions(this.store, location) })
        return
      case 'GET plan.html': {
        const document = await this.store.read(location)
        response.setHeader(
          'Content-Security-Policy',
          "sandbox; default-src 'none'; style-src 'unsafe-inline'"
        )
        response.setHeader(
          'Content-Disposition',
          `attachment; filename="ultraplan-${location.reviewId.slice(0, 8)}.html"`
        )
        sendText(
          response,
          'text/html; charset=utf-8',
          renderDocumentHtml(publicDocument(document)),
          method === 'HEAD'
        )
        return
      }
      case 'GET events': {
        if (method === 'HEAD') {
          response.writeHead(405, { Allow: 'GET' }).end()
          return
        }
        const clientId = search.get('client') ?? ''
        if (!CLIENT_ID.test(clientId)) {
          throw new UltraplanError(400, 'Invalid client id.')
        }
        if (!this.live.hasRoom(location)) {
          throw new UltraplanError(503, 'Too many viewers. Try again later.')
        }
        // Read and attach inside the review lock so no committed comment falls between them.
        await this.store.serialized(location, async () => {
          const document = await this.store.read(location)
          this.live.attach(
            location,
            clientId,
            response,
            publicDocument(document, readSession(request))
          )
        })
        return
      }
      case 'POST comments':
      case 'POST comment-edit':
      case 'POST comment-delete':
        await handleCommentWrite(this.comments, request, response, location, action, route)
        return
      case 'POST live':
        reply(
          response,
          200,
          await this.handleLive(location, await readJson(request, response), clientAddress(request))
        )
        return
      default:
        throw new UltraplanError(404, 'Not found')
    }
  }

  /** Both read every round of the plan from disk. */
  private admitVersionRead(location: UltraplanLocation, request: IncomingMessage): void {
    const client = `${location.folder}/${location.reviewId}|${clientAddress(request)}`
    if (!this.limits.allow(`${client}|versions`, 120)) {
      throw new UltraplanError(429, 'Too many requests. Wait a minute and try again.')
    }
  }

  private async blockIdsOf(location: UltraplanLocation): Promise<ReadonlySet<string>> {
    const key = `${location.folder}/${location.reviewId}`
    let ids = this.blockIds.get(key)
    if (!ids) {
      // A review's blocks never change after publishing, so frames need not reread the file.
      ids = new Set((await this.store.read(location)).blocks.map((block) => block.id))
      this.blockIds.set(key, ids)
      if (this.blockIds.size > 256) {
        this.blockIds.delete(this.blockIds.keys().next().value!)
      }
    }
    return ids
  }

  private async handleLive(
    location: UltraplanLocation,
    body: Record<string, unknown>,
    address: string
  ): Promise<unknown> {
    const client = `${location.folder}/${location.reviewId}|${address}`
    const review = `${location.folder}/${location.reviewId}`
    const allowed =
      body.op === 'start'
        ? this.limits.allow(`${client}|start`, 10) && this.limits.allow(`${review}|start`, 60)
        : this.limits.allow(`${client}|live`, 1500) && this.limits.allow(`${review}|live`, 3000)
    if (!allowed) {
      throw new UltraplanError(429, 'Too many Live Share requests. Wait a minute.')
    }
    // Collection clears the presenter inside the review lock, so stale tokens are refused here.
    if (body.op === 'renew') {
      if (!this.live.renew(location, body.token)) {
        throw new UltraplanError(409, 'You are no longer presenting.')
      }
      return { ok: true }
    }
    if (body.op === 'stop') {
      return { ok: this.live.stopPresenting(location, body.token) }
    }
    if (body.op === 'frame') {
      const frame = isRecord(body.frame) ? body.frame : {}
      const blockIds = await this.blockIdsOf(location)
      const blockId = typeof frame.blockId === 'string' ? frame.blockId : ''
      const fraction = frameNumber(frame.fraction)
      if (!blockIds.has(blockId) || fraction === undefined) {
        throw new UltraplanError(400, 'Invalid frame.')
      }
      const seq = frameNumber(body.seq)
      const published = this.live.publishFrame(location, body.token, seq, {
        blockId,
        fraction: Math.min(1, Math.max(0, fraction)),
        selection: parseSelection(frame.selection, blockIds)
      })
      if (!published) {
        throw new UltraplanError(409, 'You are no longer presenting.')
      }
      return { ok: true }
    }
    if (body.op !== 'start') {
      throw new UltraplanError(400, 'Unknown live operation.')
    }
    // Starting shares the round lock, so none begins on a replaced round, and the review lock, so
    // none begins after collection.
    return this.store.serializedRounds(location.folder, () =>
      this.store.serialized(location, async () => {
        const document = await this.store.read(location)
        if (document.state !== 'open') {
          throw new UltraplanError(409, 'This review was collected.')
        }
        await requireLatest(this.store, location)
        const clientId = typeof body.clientId === 'string' ? body.clientId : ''
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : ''
        if (!CLIENT_ID.test(clientId) || !name) {
          throw new UltraplanError(400, 'Invalid presenter.')
        }
        const started = this.live.startPresenting(location, clientId, name, body.token)
        if ('busy' in started) {
          throw new UltraplanError(409, `${started.busy?.name ?? 'Someone'} is already presenting.`)
        }
        return started
      })
    )
  }

  clear(): void {
    this.live.clear()
  }
}
