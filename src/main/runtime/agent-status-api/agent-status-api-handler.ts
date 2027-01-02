import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import type { RuntimeWorktreePsResult } from '#shared/worktree/catalog/runtime-worktree-contracts'
import type { MarkStore } from '../client/activity-marks/activity-mark-registry'
import { classifyNetworkSource } from '../rpc/transports/websocket/source-admission/network-source-class'
import type { AgentDispatches } from './agent-status-api-workers'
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
const AUTH_FAILURE_MAX_CLIENTS = 1024

export type AgentStatusApiRuntime = {
  getWorktreePs(
    limit: number,
    includeAgents: boolean,
    includeArchived: boolean,
    worktreeId?: string,
    options?: { agentInventory?: boolean; hostReadMarks?: boolean }
  ): Promise<RuntimeWorktreePsResult>
  requireStore?: () => Partial<MarkStore> | null | undefined
  /** Required too: approvals, failed tasks and coordinators known by terminal alone are only in here. */
  agentDispatches: () => AgentDispatches | undefined
  /** Required, so a host that stops passing it fails to compile instead of streaming late. */
  onWorktreeRowsChanged: (listener: () => void) => () => void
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
    // The local proxy appends the peer it saw last; earlier entries are the caller's own claim.
    const lastForwarded = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded)
      ?.split(',')
      .at(-1)
      ?.trim()
    if (lastForwarded) {
      return lastForwarded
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

function wantsEventStream(
  request: IncomingMessage,
  path: string,
  search: URLSearchParams
): boolean {
  if (path === AGENT_STATUS_STREAM_PATH || search.get('stream') === '1') {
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

  let queuedPs: Promise<RuntimeWorktreePsResult> | null = null

  const loadSnapshot = async (forceFresh = false): Promise<RuntimeWorktreePsResult> => {
    const ts = now()
    if (forceFresh && inFlightPs) {
      // The load under way may have started before the change that asked for this one.
      queuedPs ??= inFlightPs
        .catch(() => undefined)
        .then(() => {
          queuedPs = null
          return loadSnapshot(true)
        })
      return queuedPs
    }
    if (!forceFresh && cachedPs && ts - cachedPs.fetchedAt < SNAPSHOT_CACHE_TTL_MS) {
      return cachedPs.result
    }
    if (!inFlightPs) {
      inFlightPs = options.runtime
        .getWorktreePs(AGENT_STATUS_WORKTREE_LIMIT, true, false, undefined, {
          agentInventory: true,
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
      authFailures.delete(ip)
      authFailures.set(ip, { windowStart: ts, count: 1 })
      if (authFailures.size > AUTH_FAILURE_MAX_CLIENTS) {
        authFailures.delete(authFailures.keys().next().value!)
      }
      return
    }
    entry.count += 1
  }

  return (request, response) => {
    // Every request to orcad passes here first, so nothing may throw on a malformed target such as `//`.
    const target = request.url ?? ''
    const mark = target.indexOf('?')
    const path = mark === -1 ? target : target.slice(0, mark)
    if (path !== AGENT_STATUS_API_PATH && path !== AGENT_STATUS_STREAM_PATH) {
      fallback(request, response)
      return
    }
    const search = new URLSearchParams(mark === -1 ? '' : target.slice(mark + 1))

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
      if (search.has('key') || search.has('api_key') || search.has('token')) {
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

      const states = parseRequestedAgentStates(search.get('states'))

      if (!headOnly && wantsEventStream(request, path, search)) {
        if (!response.destroyed) {
          sseHub.openStream(request, response, {
            loadSnapshot,
            verifyKeyStillValid: () => verifier.verify(providedKey),
            states,
            now,
            host: options.host,
            dispatches: options.runtime.agentDispatches,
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
        host: options.host,
        dispatches: options.runtime.agentDispatches()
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
