// In-memory only: SSE viewers, the presenter's lease and the latest presenter frame per review.
import { randomBytes } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import type { UltraplanDocument } from '#shared/file-preview/ultraplan-contract'
import type { UltraplanLocation } from './ultraplan-store'

export const PRESENTER_LEASE_MS = 15_000
const HEARTBEAT_MS = 15_000
const MIN_FRAME_INTERVAL_MS = 80
const MAX_BUFFERED_BYTES = 1024 * 1024
const MAX_VIEWERS_PER_REVIEW = 200
const SNAPSHOT_DRAIN_MS = 30_000

export type LiveSelection = {
  startBlock: string
  startOffset: number
  endBlock: string
  endOffset: number
}

export type LiveFrame = {
  seq: number
  clientId: string
  blockId: string
  fraction: number
  selection: LiveSelection | null
}

type Presenter = {
  clientId: string
  name: string
  token: string
  timer: NodeJS.Timeout
  // The presenter's own frame counter: requests can arrive out of order.
  lastClientSeq: number
}

type Viewer = { clientId: string; response: ServerResponse }

type Room = {
  key: string
  location: UltraplanLocation
  viewers: Set<Viewer>
  presenter?: Presenter
  frame?: LiveFrame
  pendingFrame?: Omit<LiveFrame, 'seq'>
  frameTimer?: NodeJS.Timeout
  lastFrameAt: number
  seq: number
  heartbeat?: NodeJS.Timeout
}

export type PresenterView = { clientId: string; name: string } | null

export class UltraplanLive {
  private readonly rooms = new Map<string, Room>()

  /** `stillExists` lets a heartbeat end streams once the session folder is deleted. */
  constructor(private readonly stillExists: (location: UltraplanLocation) => Promise<boolean>) {}

  private room(location: UltraplanLocation): Room {
    const key = `${location.folder}/${location.reviewId}`
    let room = this.rooms.get(key)
    if (!room) {
      room = { key, location, viewers: new Set(), lastFrameAt: 0, seq: 0 }
      this.rooms.set(key, room)
    }
    return room
  }

  private dropIfIdle(room: Room): void {
    if (room.viewers.size === 0 && !room.presenter) {
      clearTimeout(room.heartbeat)
      room.heartbeat = undefined
      clearTimeout(room.frameTimer)
      room.frameTimer = undefined
      if (this.rooms.get(room.key) === room) {
        this.rooms.delete(room.key)
      }
    }
  }

  presenterOf(location: UltraplanLocation): PresenterView {
    const presenter = this.rooms.get(`${location.folder}/${location.reviewId}`)?.presenter
    return presenter ? { clientId: presenter.clientId, name: presenter.name } : null
  }

  frameOf(location: UltraplanLocation): LiveFrame | null {
    const room = this.rooms.get(`${location.folder}/${location.reviewId}`)
    return room?.presenter ? (room.frame ?? null) : null
  }

  hasRoom(location: UltraplanLocation): boolean {
    const room = this.rooms.get(`${location.folder}/${location.reviewId}`)
    return !room || room.viewers.size < MAX_VIEWERS_PER_REVIEW
  }

  /** Write to a viewer, dropping it when closed or not draining; it reconnects for a fresh snapshot. */
  private write(room: Room, viewer: Viewer, chunk: string): void {
    const { response } = viewer
    if (response.destroyed || response.writableEnded) {
      room.viewers.delete(viewer)
      return
    }
    if (response.writableLength > MAX_BUFFERED_BYTES) {
      room.viewers.delete(viewer)
      response.destroy()
      return
    }
    response.write(chunk)
  }

  broadcast(location: UltraplanLocation, event: string, data: unknown): void {
    const room = this.rooms.get(`${location.folder}/${location.reviewId}`)
    if (!room) {
      return
    }
    const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    for (const viewer of Array.from(room.viewers)) {
      this.write(room, viewer, chunk)
    }
  }

  /** Attach a viewer and send its snapshot first; call inside the review lock so no event slips between. */
  attach(
    location: UltraplanLocation,
    clientId: string,
    response: ServerResponse,
    document: UltraplanDocument
  ): void {
    // A client that left while the snapshot was read already fired 'close'; never register it.
    if (response.destroyed || response.writableEnded || response.socket?.destroyed !== false) {
      return
    }
    const room = this.room(location)
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive'
    })
    response.flushHeaders()
    const viewer = { clientId, response }
    const snapshot = {
      document,
      presenter: this.presenterOf(location),
      frame: this.frameOf(location)
    }
    if (document.state === 'collected' || room.viewers.size >= MAX_VIEWERS_PER_REVIEW) {
      // A collected review has nothing live left; the reader renders the final snapshot and stops.
      response.write(`retry: 600000\nevent: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`)
      response.end()
      this.dropIfIdle(room)
      return
    }
    room.viewers.add(viewer)
    response.write(`retry: 2000\nevent: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`)
    if (response.writableLength > MAX_BUFFERED_BYTES) {
      // A large snapshot gets a deadline to drain, so stalled readers cannot pin it in memory.
      const deadline = setTimeout(() => response.destroy(), SNAPSHOT_DRAIN_MS).unref()
      response.once('drain', () => clearTimeout(deadline))
      response.once('close', () => clearTimeout(deadline))
    }
    if (!room.heartbeat) {
      this.scheduleHeartbeat(room)
    }
    response.on('close', () => {
      room.viewers.delete(viewer)
      const stillConnected = Array.from(room.viewers).some((other) => other.clientId === clientId)
      if (room.presenter?.clientId === clientId && !stillConnected) {
        this.clearPresenter(room)
      }
      this.dropIfIdle(room)
    })
  }

  private scheduleHeartbeat(room: Room, delay = HEARTBEAT_MS): void {
    // Serialize filesystem probes and back off on errors while viewers are connected.
    room.heartbeat = setTimeout(async () => {
      const exists = await this.stillExists(room.location).catch(() => null)
      if (this.rooms.get(room.key) !== room) {
        return
      }
      if (exists === false) {
        return this.end(room.location, 'gone', { message: 'This review no longer exists.' })
      }
      for (const viewer of Array.from(room.viewers)) {
        this.write(room, viewer, ': ping\n\n')
      }
      room.heartbeat = undefined
      this.dropIfIdle(room)
      if (room.viewers.size > 0) {
        this.scheduleHeartbeat(room, exists === null ? Math.min(delay * 2, 45_000) : HEARTBEAT_MS)
      }
    }, delay).unref()
  }

  /** Send a final event and close every stream of a review. */
  end(location: UltraplanLocation, event: string, data: unknown): void {
    const room = this.rooms.get(`${location.folder}/${location.reviewId}`)
    if (!room) {
      return
    }
    if (room.presenter) {
      clearTimeout(room.presenter.timer)
      room.presenter = undefined
    }
    room.frame = undefined
    room.pendingFrame = undefined
    const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    for (const viewer of Array.from(room.viewers)) {
      this.write(room, viewer, chunk)
      viewer.response.end()
    }
    room.viewers.clear()
    this.dropIfIdle(room)
  }

  private clearPresenter(room: Room): void {
    if (!room.presenter) {
      return
    }
    clearTimeout(room.presenter.timer)
    clearTimeout(room.frameTimer)
    room.frameTimer = undefined
    room.presenter = undefined
    room.frame = undefined
    room.pendingFrame = undefined
    this.broadcast(room.location, 'presenter', { presenter: null })
  }

  private leaseTimer(room: Room): NodeJS.Timeout {
    return setTimeout(() => {
      this.clearPresenter(room)
      this.dropIfIdle(room)
    }, PRESENTER_LEASE_MS).unref()
  }

  startPresenting(
    location: UltraplanLocation,
    clientId: string,
    name: string,
    token: unknown
  ): { token: string } | { busy: PresenterView } {
    const room = this.room(location)
    const current = room.presenter
    // Client ids are public in snapshots, so only the current lease token may restart a lease.
    if (current && current.token !== token) {
      return { busy: { clientId: current.clientId, name: current.name } }
    }
    if (current) {
      clearTimeout(current.timer)
      clearTimeout(room.frameTimer)
      room.frameTimer = undefined
      room.pendingFrame = undefined
    }
    room.presenter = {
      clientId,
      name,
      token: randomBytes(16).toString('hex'),
      timer: this.leaseTimer(room),
      lastClientSeq: -1
    }
    room.frame = undefined
    this.broadcast(location, 'presenter', { presenter: { clientId, name } })
    return { token: room.presenter.token }
  }

  private presenterWithToken(location: UltraplanLocation, token: unknown): Room | undefined {
    const room = this.rooms.get(`${location.folder}/${location.reviewId}`)
    return room?.presenter && typeof token === 'string' && room.presenter.token === token
      ? room
      : undefined
  }

  renew(location: UltraplanLocation, token: unknown): boolean {
    const room = this.presenterWithToken(location, token)
    if (!room?.presenter) {
      return false
    }
    room.presenter.timer.refresh()
    return true
  }

  stopPresenting(location: UltraplanLocation, token: unknown): boolean {
    const room = this.presenterWithToken(location, token)
    if (!room) {
      return false
    }
    this.clearPresenter(room)
    this.dropIfIdle(room)
    return true
  }

  /** Keep only the latest frame; broadcasts are coalesced to at most one per interval. */
  publishFrame(
    location: UltraplanLocation,
    token: unknown,
    clientSeq: number | undefined,
    frame: Omit<LiveFrame, 'seq' | 'clientId'>
  ): boolean {
    const room = this.presenterWithToken(location, token)
    if (!room?.presenter) {
      return false
    }
    room.presenter.timer.refresh()
    if (clientSeq !== undefined) {
      if (clientSeq <= room.presenter.lastClientSeq) {
        return true
      }
      room.presenter.lastClientSeq = clientSeq
    }
    room.pendingFrame = { ...frame, clientId: room.presenter.clientId }
    const flush = () => {
      room.frameTimer = undefined
      if (!room.pendingFrame || !room.presenter) {
        return
      }
      room.seq += 1
      room.frame = { ...room.pendingFrame, seq: room.seq }
      room.pendingFrame = undefined
      room.lastFrameAt = Date.now()
      this.broadcast(location, 'live', room.frame)
    }
    const wait = room.lastFrameAt + MIN_FRAME_INTERVAL_MS - Date.now()
    if (wait <= 0) {
      flush()
    } else if (!room.frameTimer) {
      room.frameTimer = setTimeout(flush, wait).unref()
    }
    return true
  }

  /** Orcad is stopping. Reviews outlive it, so streams just close and readers reconnect. */
  clear(): void {
    for (const room of Array.from(this.rooms.values())) {
      clearTimeout(room.presenter?.timer)
      room.presenter = undefined
      for (const viewer of Array.from(room.viewers)) {
        viewer.response.end()
      }
      room.viewers.clear()
      this.dropIfIdle(room)
    }
  }
}
