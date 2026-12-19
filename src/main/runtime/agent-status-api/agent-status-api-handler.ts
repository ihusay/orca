import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import type { RuntimeWorktreePsResult } from '../../../shared/worktree/catalog/runtime-worktree-contracts'
import type { MarkStore } from '../client/activity-marks/activity-mark-registry'
import { classifyNetworkSource } from '../rpc/transports/websocket/source-admission/network-source-class'
import { extractStatusApiKeyFromHeaders, StatusApiKeyVerifier } from './agent-status-api-keys'
import {
  parseRequestedAgentStates,
  projectAgentStatusApiResponse
} from './agent-status-api-projection'
import {
  AgentStatusSseHub,
  subscribeDefaultAgentStatusUpdates,
  type AgentStatusUpdateSubscriber
} from './agent-status-api-stream'

export const AGENT_STATUS_API_PATH = '/api/v1/agent-status'
export const AGENT_STATUS_STREAM_PATH = '/api/v1/agent-status/stream'
const AGENT_STATUS_WORKTREE_LIMIT = 10_000
const SNAPSHOT_CACHE_TTL_MS = 1_000
const AUTH_FAILURE_WINDOW_MS = 60_000
const AUTH_FAILURE_MAX_PER_WINDOW = 30

export type AgentStatusApiRuntime = {
  getWorktreePs(
    limit: number,
    includeAgents: boolean,
    includeArchived: boolean,
    worktreeId?: string,
    options?: { includeSidebarHidden?: boolean; hostReadMarks?: boolean }
  ): Promise<RuntimeWorktreePsResult>
  requireStore?: () => Partial<MarkStore> | null | undefined
  onAgentListChanged?: (listener: (paneKeys: ReadonlySet<string> | null) => void) => () => void
}

export type AgentStatusApiHandlerOptions = {
  runtime: AgentStatusApiRuntime
  userDataPath: string
  env?: NodeJS.ProcessEnv
  now?: () => number
  host?: string
  subscribeUpdates?: AgentStatusUpdateSubscriber
  sseDebounceMs?: number
  sseHeartbeatMs?: number
  sseReconcileMs?: number
}

type FailureWindow = {
  windowStart: number
  count: number
}

function clientIpKey(request: IncomingMessage): string {
  const remote = request.socket.remoteAddress ?? 'unknown'
  if (classifyNetworkSource(remote) === 'loopback') {
    const realIp = request.headers['x-real-ip']
    if (typeof realIp === 'string' && realIp.trim().length > 0) {
      return realIp.trim()
    }
    const forwarded = request.headers['x-forwarded-for']
    const firstForwarded = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
      ?.split(',')[0]
      ?.trim()
    if (firstForwarded) {
      return firstForwarded
    }
  }
  return remote
}

function writeJson(
  response: ServerResponse,
  statusCode: number,
  body: unknown,
  headOnly: boolean
): void {
  const payload = Buffer.from(JSON.stringify(body), 'utf8')
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': payload.length,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow'
  })
  response.end(headOnly ? undefined : payload)
}

function wantsEventStream(request: IncomingMessage, url: URL): boolean {
  if (url.pathname === AGENT_STATUS_STREAM_PATH || url.searchParams.get('stream') === '1') {
    return true
  }
  const accept = request.headers.accept
  const acceptValue = Array.isArray(accept) ? accept.join(',') : (accept ?? '')
  return acceptValue.toLowerCase().includes('text/event-stream')
}

export function withAgentStatusApi(
  options: AgentStatusApiHandlerOptions,
  fallback: RequestListener
): RequestListener {
  const verifier = new StatusApiKeyVerifier({
    userDataPath: options.userDataPath,
    env: options.env
  })
  const now = options.now ?? Date.now
  const subscribeUpdates =
    options.subscribeUpdates ??
    ((onChange) => subscribeDefaultAgentStatusUpdates(onChange, options.runtime))
  const sseHub = new AgentStatusSseHub()
  const authFailures = new Map<string, FailureWindow>()
  let cachedPs: { fetchedAt: number; result: RuntimeWorktreePsResult } | null = null
  let inFlightPs: Promise<RuntimeWorktreePsResult> | null = null

  const loadSnapshot = async (forceFresh = false): Promise<RuntimeWorktreePsResult> => {
    const ts = now()
    if (!forceFresh && cachedPs && ts - cachedPs.fetchedAt < SNAPSHOT_CACHE_TTL_MS) {
      return cachedPs.result
    }
    if (!inFlightPs) {
      inFlightPs = options.runtime
        .getWorktreePs(AGENT_STATUS_WORKTREE_LIMIT, true, false, undefined, {
          includeSidebarHidden: true,
          hostReadMarks: true
        })
        .then((result) => {
          cachedPs = { fetchedAt: now(), result }
          return result
        })
        .finally(() => {
          inFlightPs = null
        })
    }
    return inFlightPs
  }

  const isRateLimited = (ip: string, ts: number): boolean => {
    const entry = authFailures.get(ip)
    if (!entry) {
      return false
    }
    if (ts - entry.windowStart >= AUTH_FAILURE_WINDOW_MS) {
      authFailures.delete(ip)
      return false
    }
    return entry.count >= AUTH_FAILURE_MAX_PER_WINDOW
  }

  const recordAuthFailure = (ip: string, ts: number): void => {
    const entry = authFailures.get(ip)
    if (!entry || ts - entry.windowStart >= AUTH_FAILURE_WINDOW_MS) {
      authFailures.set(ip, { windowStart: ts, count: 1 })
      if (authFailures.size > 1024) {
        for (const [key, value] of authFailures) {
          if (ts - value.windowStart >= AUTH_FAILURE_WINDOW_MS) {
            authFailures.delete(key)
          }
        }
      }
      return
    }
    entry.count += 1
  }

  return (request, response) => {
    const rawUrl = request.url ?? ''
    const url = new URL(rawUrl, 'http://localhost')
    if (url.pathname !== AGENT_STATUS_API_PATH && url.pathname !== AGENT_STATUS_STREAM_PATH) {
      fallback(request, response)
      return
    }

    const headOnly = request.method === 'HEAD'
    if (request.method !== 'GET' && !headOnly) {
      response.writeHead(405, {
        Allow: 'GET, HEAD',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      })
      response.end()
      return
    }

    const handleRequest = async (): Promise<void> => {
      if (!(await verifier.isEnabled())) {
        if (!response.destroyed) {
          writeJson(response, 404, { error: 'not_found' }, headOnly)
        }
        return
      }

      const ts = now()
      const ip = clientIpKey(request)
      if (isRateLimited(ip, ts)) {
        if (!response.destroyed) {
          writeJson(response, 429, { error: 'too_many_requests' }, headOnly)
        }
        return
      }

      // Reject keys placed in query strings so credentials never appear in proxy access logs.
      if (
        url.searchParams.has('key') ||
        url.searchParams.has('api_key') ||
        url.searchParams.has('token')
      ) {
        recordAuthFailure(ip, ts)
        if (!response.destroyed) {
          writeJson(response, 400, { error: 'query_key_not_allowed' }, headOnly)
        }
        return
      }

      const providedKey = extractStatusApiKeyFromHeaders(request.headers)
      if (!(await verifier.verify(providedKey))) {
        recordAuthFailure(ip, ts)
        if (!response.destroyed) {
          response.setHeader('WWW-Authenticate', 'Bearer realm="orca-agent-status"')
          writeJson(response, 401, { error: 'unauthorized' }, headOnly)
        }
        return
      }

      const states = parseRequestedAgentStates(url.searchParams.get('states'))

      if (!headOnly && wantsEventStream(request, url)) {
        if (!response.destroyed) {
          sseHub.openStream(request, response, {
            loadSnapshot,
            verifyKeyStillValid: () => verifier.verify(providedKey),
            states,
            now,
            host: options.host,
            subscribeUpdates,
            debounceMs: options.sseDebounceMs,
            heartbeatMs: options.sseHeartbeatMs,
            reconcileMs: options.sseReconcileMs
          })
        }
        return
      }

      const ps = await loadSnapshot()
      if (response.destroyed) {
        return
      }
      const payload = projectAgentStatusApiResponse(ps, {
        now: now(),
        states,
        host: options.host
      })
      writeJson(response, 200, payload, headOnly)
    }

    void handleRequest().catch(() => {
      if (!response.headersSent && !response.destroyed) {
        writeJson(response, 500, { error: 'internal_error' }, headOnly)
      }
    })
  }
}
