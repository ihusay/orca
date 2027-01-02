import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHash } from 'node:crypto'
import type { RuntimeWorktreePsResult } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { agentHookServer } from '../../agent-hooks/server/agent-hook-server'
import {
  activityMarkRegistryForStore,
  type MarkStore
} from '../client/activity-marks/activity-mark-registry'
import {
  projectAgentStatusApiResponse,
  type AgentStatusApiState
} from './agent-status-api-projection'
import type { AgentDispatches } from './agent-status-api-workers'

const MAX_SSE_CLIENTS = 16
const DEFAULT_DEBOUNCE_MS = 250
const DEFAULT_HEARTBEAT_MS = 20_000
const DEFAULT_RECONCILE_MS = 15_000
const MAX_BUFFERED_BYTES = 1024 * 1024

export type AgentStatusUpdateSubscriber = (onChange: () => void) => () => void

export function subscribeDefaultAgentStatusUpdates(
  onChange: () => void,
  runtime: {
    requireStore?: () => Partial<MarkStore> | null | undefined
    onWorktreeRowsChanged: (listener: () => void) => () => void
  }
): () => void {
  const unsubChanges = agentHookServer.subscribeStatusRowMutations(() => onChange())
  const unsubDrop = agentHookServer.subscribeStatusDrop(() => onChange())
  const unsubClear = agentHookServer.subscribePaneStatusClear(() => onChange())
  // Titles, tabs and chats change rows without a hook event.
  const unsubRows = runtime.onWorktreeRowsChanged(() => onChange())
  let unsubMarks: (() => void) | null = null
  try {
    const store = runtime.requireStore?.()
    unsubMarks = activityMarkRegistryForStore(store)?.subscribe(() => onChange()) ?? null
  } catch {
    // Store may not be ready in minimal runtimes; reconcile timer still covers read marks.
  }
  return () => {
    unsubChanges()
    unsubDrop()
    unsubClear()
    unsubRows()
    unsubMarks?.()
  }
}

export type AgentStatusSseStreamOptions = {
  loadSnapshot: (forceFresh?: boolean) => Promise<RuntimeWorktreePsResult>
  verifyKeyStillValid: () => boolean | Promise<boolean>
  states: ReadonlySet<AgentStatusApiState>
  now: () => number
  host?: string
  dispatches: () => AgentDispatches | undefined
  subscribeUpdates: AgentStatusUpdateSubscriber
  debounceMs?: number
  heartbeatMs?: number
  reconcileMs?: number
}

function agentsFingerprint(agents: unknown): string {
  return createHash('sha256').update(JSON.stringify(agents)).digest('base64url')
}

export class AgentStatusSseHub {
  private readonly activeStreams = new Set<ServerResponse>()

  get size(): number {
    return this.activeStreams.size
  }

  openStream(
    request: IncomingMessage,
    response: ServerResponse,
    options: AgentStatusSseStreamOptions
  ): void {
    if (this.activeStreams.size >= MAX_SSE_CLIENTS) {
      const payload = Buffer.from(JSON.stringify({ error: 'too_many_streams' }), 'utf8')
      response.writeHead(503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': payload.length,
        'Cache-Control': 'no-store'
      })
      response.end(payload)
      return
    }

    this.activeStreams.add(response)
    request.socket.setKeepAlive(true, 15_000)

    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow'
    })
    response.flushHeaders?.()
    response.write('retry: 3000\n\n')

    const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS
    const heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS
    const reconcileMs = options.reconcileMs ?? DEFAULT_RECONCILE_MS

    let closed = false
    let lastDigest: string | null = null
    let pushing = false
    let pendingPush = false
    let debounceTimer: ReturnType<typeof setTimeout> | null = null

    const safeWrite = (chunk: string): boolean => {
      if (closed || response.destroyed || response.writableEnded) {
        return false
      }
      // A client that stopped reading reconnects for a fresh snapshot instead of filling memory.
      if (response.writableLength > MAX_BUFFERED_BYTES) {
        cleanup()
        response.destroy()
        return false
      }
      try {
        response.write(chunk)
        return true
      } catch {
        cleanup()
        return false
      }
    }

    const pushSnapshot = async (forceFresh: boolean): Promise<void> => {
      if (closed) {
        return
      }
      if (!(await options.verifyKeyStillValid())) {
        safeWrite('event: error\ndata: {"error":"unauthorized"}\n\n')
        cleanup()
        return
      }
      if (pushing) {
        pendingPush = true
        return
      }
      pushing = true
      try {
        const ps = await options.loadSnapshot(forceFresh)
        if (closed) {
          return
        }
        const payload = projectAgentStatusApiResponse(ps, {
          now: options.now(),
          states: options.states,
          host: options.host,
          dispatches: options.dispatches()
        })
        const digest = agentsFingerprint(payload.agents)
        if (digest !== lastDigest) {
          lastDigest = digest
          safeWrite(`event: snapshot\ndata: ${JSON.stringify(payload)}\n\n`)
        }
      } catch {
        // Keep stream open; next reconcile/event will recover.
      } finally {
        pushing = false
        if (pendingPush && !closed) {
          pendingPush = false
          void pushSnapshot(true)
        }
      }
    }

    const schedulePush = (): void => {
      if (closed || debounceTimer) {
        return
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        void pushSnapshot(true)
      }, debounceMs)
    }

    const unsubscribe = options.subscribeUpdates(schedulePush)
    const heartbeatTimer = setInterval(() => {
      void Promise.resolve(options.verifyKeyStillValid())
        // A key that can't be checked is not accepted.
        .catch(() => false)
        .then((valid) => {
          if (closed) {
            return
          }
          if (!valid) {
            safeWrite('event: error\ndata: {"error":"unauthorized"}\n\n')
            cleanup()
            return
          }
          safeWrite(': keepalive\n\n')
        })
    }, heartbeatMs)
    const reconcileTimer = setInterval(() => {
      void pushSnapshot(true)
    }, reconcileMs)

    const cleanup = (): void => {
      if (closed) {
        return
      }
      closed = true
      this.activeStreams.delete(response)
      if (debounceTimer) {
        clearTimeout(debounceTimer)
        debounceTimer = null
      }
      clearInterval(heartbeatTimer)
      clearInterval(reconcileTimer)
      unsubscribe()
      if (!response.destroyed && !response.writableEnded) {
        response.end()
      }
    }

    request.once('close', cleanup)
    response.once('close', cleanup)
    response.once('error', cleanup)

    void pushSnapshot(false)
  }
}
