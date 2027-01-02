import { hostname } from 'node:os'
import { agentRowDisplayDotState } from '#shared/agent-row-dot-state'
import { resolveAgentRowState } from '#shared/agent-status/presentation/agent-row-decay-state'
import { structuredAgentSessionIdFromTabId } from '#shared/agent-session/view/structured-agent-session-tab-id'
import {
  readAgentWorkers,
  type AgentDispatches,
  type WorkerCount
} from './agent-status-api-workers'
import type {
  RuntimeWorktreeAgentRow,
  RuntimeWorktreePsSummary
} from '#shared/worktree/catalog/runtime-worktree-contracts'

export const AGENT_STATUS_API_STATES = [
  'waiting',
  'blocked',
  'working',
  'monitoring',
  'failed',
  'unconfirmed',
  'done_unread',
  'interrupted',
  'unverifiable',
  'done_read',
  'idle'
] as const

export type AgentStatusApiState = (typeof AGENT_STATUS_API_STATES)[number]

export const DEFAULT_AGENT_STATUS_API_STATES: ReadonlySet<AgentStatusApiState> = new Set([
  'waiting',
  'blocked',
  'working',
  'monitoring',
  'failed',
  'unconfirmed',
  'done_unread'
])

const STATE_BY_NAME: ReadonlyMap<string, AgentStatusApiState> = new Map(
  AGENT_STATUS_API_STATES.map((state) => [state, state])
)

const STATUS_RANK: Record<AgentStatusApiState, number> = {
  waiting: 0,
  blocked: 1,
  failed: 2,
  unconfirmed: 3,
  working: 4,
  monitoring: 5,
  done_unread: 6,
  interrupted: 7,
  unverifiable: 8,
  done_read: 9,
  idle: 10
}

const USES_TOOL: ReadonlySet<AgentStatusApiState> = new Set([
  'waiting',
  'blocked',
  'working',
  'monitoring'
])

const INPUT_SUMMARY_MAX_CHARS = 240
const ASSISTANT_SUMMARY_MAX_CHARS = 200

export type AgentStatusApiItem = {
  id: string
  orcaSessionId: string | null
  kind: 'chat' | 'terminal'
  agentType: string | null
  status: AgentStatusApiState
  workspace: string
  repo: string | null
  sessionName: string
  lastInputSummary: string | null
  lastAssistantSummary: string | null
  toolName: string | null
  stateStartedAt: number
  updatedAt: number
  unread: boolean
  /** Another agent dispatched it. False while it works, asks or failed and the topmost agent isn't sent. */
  isWorker: boolean
  /** Every worker below it, while any still runs: `running` of `total`. `status` already includes them. */
  workers: WorkerCount | null
}

export type AgentStatusApiResponse = {
  version: 1
  serverTime: number
  host: string
  agents: AgentStatusApiItem[]
}

export function parseRequestedAgentStates(
  rawStatesParam: string | null
): ReadonlySet<AgentStatusApiState> {
  if (!rawStatesParam || rawStatesParam.trim().length === 0) {
    return DEFAULT_AGENT_STATUS_API_STATES
  }
  const selected = new Set<AgentStatusApiState>()
  for (const part of rawStatesParam.split(',')) {
    const state = STATE_BY_NAME.get(part.trim())
    if (state) {
      selected.add(state)
    }
  }
  return selected
}

export function resolveAgentStatusApiState(
  row: RuntimeWorktreeAgentRow,
  now: number
): { status: AgentStatusApiState; unread: boolean } {
  const rowState = resolveAgentRowState(row, now, row.hasLivePty === true)
  const dotState = agentRowDisplayDotState({ state: rowState, entry: row })
  const unread = row.activity?.unread === true
  const cleared = row.activity?.listed === false && row.activity.unread !== true

  switch (dotState) {
    case 'waiting':
      return { status: 'waiting', unread }
    case 'blocked':
    case 'permission':
      return { status: 'blocked', unread }
    case 'working':
      return { status: 'working', unread }
    case 'monitoring':
      return { status: 'monitoring', unread }
    case 'failed':
      return { status: 'failed', unread }
    case 'unconfirmed':
      return { status: 'unconfirmed', unread }
    case 'interrupted':
      return { status: 'interrupted', unread }
    case 'unverifiable':
      return { status: 'unverifiable', unread }
    case 'done':
      return {
        status: unread && !cleared ? 'done_unread' : 'done_read',
        unread: unread && !cleared
      }
    case 'idle':
      return { status: 'idle', unread: false }
  }
}

function summarizeText(raw: string | null | undefined, maxChars: number): string | null {
  if (!raw) {
    return null
  }
  const collapsed = raw.replace(/\s+/g, ' ').trim()
  if (collapsed.length === 0) {
    return null
  }
  if (collapsed.length <= maxChars) {
    return collapsed
  }
  return `${collapsed.slice(0, maxChars - 1).trimEnd()}…`
}

function resolveSessionName(row: RuntimeWorktreeAgentRow, workspace: string): string {
  const candidates = [
    row.conversationName,
    row.displayName,
    row.taskTitle,
    workspace,
    row.agentType
  ]
  for (const candidate of candidates) {
    const trimmed = candidate?.trim()
    if (trimmed) {
      return trimmed
    }
  }
  return 'Session'
}

export function projectAgentStatusApiResponse(
  ps: {
    worktrees: readonly Pick<
      RuntimeWorktreePsSummary,
      'worktreeId' | 'repo' | 'displayName' | 'workspaceKind' | 'agents'
    >[]
  },
  options: {
    now?: number
    states?: ReadonlySet<AgentStatusApiState>
    host?: string
    /** Who dispatched whom, and how each dispatch stands. */
    dispatches?: AgentDispatches
  } = {}
): AgentStatusApiResponse {
  const now = options.now ?? Date.now()
  const states = options.states ?? DEFAULT_AGENT_STATUS_API_STATES
  const agents: AgentStatusApiItem[] = []
  const withWorkers = readAgentWorkers(
    ps.worktrees.flatMap((worktree) => worktree.agents),
    {
      dispatches: options.dispatches,
      ownStatus: (row) => resolveAgentStatusApiState(row, now).status,
      isSent: (status) => states.has(status)
    }
  )

  for (const worktree of ps.worktrees) {
    const workspace = worktree.displayName || worktree.repo || worktree.worktreeId
    const repo =
      worktree.repo && worktree.workspaceKind !== 'folder-workspace' ? worktree.repo : null
    for (const row of worktree.agents) {
      const own = resolveAgentStatusApiState(row, now)
      const { own: says, status, since, workers, isWorker } = withWorkers(row)
      if (!states.has(status)) {
        continue
      }
      agents.push({
        id: row.paneKey,
        orcaSessionId: row.orcaSessionId ?? null,
        kind: structuredAgentSessionIdFromTabId(row.paneKey) === null ? 'terminal' : 'chat',
        agentType: row.agentType ?? null,
        status,
        workspace,
        repo,
        sessionName: resolveSessionName(row, workspace),
        lastInputSummary: summarizeText(row.prompt, INPUT_SUMMARY_MAX_CHARS),
        lastAssistantSummary: summarizeText(row.lastAssistantMessage, ASSISTANT_SUMMARY_MAX_CHARS),
        // A stopped agent's row keeps its last tool, and a worker's question is not about this one.
        toolName:
          USES_TOOL.has(own.status) && (status !== 'waiting' || says === 'waiting')
            ? (row.toolName ?? null)
            : null,
        stateStartedAt: since,
        updatedAt: row.updatedAt,
        // Its finish is news once its workers are done too.
        unread: own.unread && status === own.status,
        isWorker,
        workers
      })
    }
  }

  agents.sort((a, b) => {
    const rankDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status]
    if (rankDiff !== 0) {
      return rankDiff
    }
    return b.updatedAt - a.updatedAt
  })

  return {
    version: 1,
    serverTime: now,
    host: options.host ?? hostname(),
    agents
  }
}
