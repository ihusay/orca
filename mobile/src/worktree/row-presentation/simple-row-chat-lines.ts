import {
  isOrcaNotePrompt,
  isPromptWrittenByOrca
} from '#shared/agent-status/presentation/orca-written-prompt'
import { isRestartContinuationMessage } from '#shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import type { AgentType } from '#shared/agent-status/contracts/agent-status-types'
import { getAgentRowPrimaryText } from '#shared/agent-status/presentation/agent-row-primary-text'
import { formatAgentTypeLabel } from '#shared/agent-status/presentation/agent-type-label'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { markdownPreviewLine } from '../../components/markdown/parsing/markdown-preview-line'
import { agentDotState } from '../agent-lineage/agent-row-display'

/** Newest first: a closed workspace shows the first alone. */
export function sessionsByRecency(
  agents: readonly RuntimeWorktreeAgentRow[] | undefined
): RuntimeWorktreeAgentRow[] {
  return [...(agents ?? [])].sort((a, b) => b.updatedAt - a.updatedAt)
}

export type SimpleAgentKindMark = {
  paneKey: string
  agentType: AgentType
  running: boolean
}

function isAgentRowRunning(agent: RuntimeWorktreeAgentRow, now: number): boolean {
  const status = agent.activity?.listed === true ? agent.activity.status : agentDotState(agent, now)
  return status === 'working' || status === 'monitoring'
}

/** True when at least one unlisted working agent can decay to stale over time without prop changes. */
export function hasDecayEligibleRunningAgent(agents: readonly RuntimeWorktreeAgentRow[]): boolean {
  return agents.some(
    (agent) =>
      agent.agentType != null &&
      agent.activity?.listed !== true &&
      agent.state === 'working' &&
      !agent.structuredHostOwned
  )
}

/** Primitive snapshot key for `useSharedNowSnapshot`: only changes when the set of running agent types changes. */
export function runningAgentKindsKey(
  agents: readonly RuntimeWorktreeAgentRow[],
  now: number
): string {
  const running = new Set<AgentType>()
  for (const agent of agents) {
    if (agent.agentType && isAgentRowRunning(agent, now)) {
      running.add(agent.agentType)
    }
  }
  return [...running].sort().join(',')
}

export function summarizeSimpleAgentKinds(
  agents: readonly RuntimeWorktreeAgentRow[],
  runningKey: string
): SimpleAgentKindMark[] {
  const runningSet = new Set<string>(runningKey ? runningKey.split(',') : [])
  const byType = new Map<AgentType, SimpleAgentKindMark>()
  for (const agent of agents) {
    if (!agent.agentType || byType.has(agent.agentType)) {
      continue
    }
    byType.set(agent.agentType, {
      paneKey: agent.paneKey,
      agentType: agent.agentType,
      running: runningSet.has(agent.agentType)
    })
  }
  return [...byType.values()]
}

export function flattenSingleLine(text: string | null | undefined): string {
  return text?.replace(/\s+/g, ' ').trim() ?? ''
}

/** The newest thing a person asked it; null when only agents or Orca wrote to it. */
export function latestAgentPromptPreview(
  agent: Pick<RuntimeWorktreeAgentRow, 'prompt' | 'latestUserPrompt'> | undefined
): string | null {
  if (!agent) {
    return null
  }
  const prompt =
    (agent.latestUserPrompt === undefined ? agent.prompt : agent.latestUserPrompt) ?? ''
  const trimmed = prompt.trim()
  // A terminal, or an older host, tells only the newest prompt, whoever wrote it.
  if (!trimmed || isPromptWrittenByOrca(trimmed) || isRestartContinuationMessage(trimmed)) {
    return null
  }
  return promptPreviewLine(prompt)
}

function promptPreviewLine(prompt: string): string | null {
  const raw = flattenSingleLine(getAgentRowPrimaryText({ prompt }))
  return raw ? markdownPreviewLine(raw) : null
}

/** What names a session without a title: a person's words, else the task another agent gave it. */
export function untitledSessionLine(agent: RuntimeWorktreeAgentRow): string | null {
  return (
    latestAgentPromptPreview(agent) ??
    (isOrcaNotePrompt(agent.prompt.trim()) ? null : promptPreviewLine(agent.prompt))
  )
}

/** Resolves Line 1 session title and Line 2 latest user prompt, suppressing restart boilerplate, agent-type placeholders and duplicates. */
export function resolveSimpleChatLines(args: {
  rawTitle: string | null | undefined
  agent:
    | Pick<
        RuntimeWorktreeAgentRow,
        'prompt' | 'latestUserPrompt' | 'agentType' | 'conversationName' | 'conversationForked'
      >
    | undefined
}): { sessionTitle: string | null; latestPrompt: string | null } {
  const { agent } = args
  const latestPrompt = latestAgentPromptPreview(agent)
  const rawTrimmed = args.rawTitle?.trim() ?? ''
  const cleanTitle =
    rawTrimmed && !isRestartContinuationMessage(rawTrimmed) ? flattenSingleLine(rawTrimmed) : ''
  const typeLabel = formatAgentTypeLabel(agent?.agentType ?? null)
  const keepForkTitle =
    agent?.conversationForked === true &&
    cleanTitle !== '' &&
    cleanTitle === flattenSingleLine(agent.conversationName)
  const isDuplicatePrompt =
    !keepForkTitle &&
    latestPrompt !== null &&
    cleanTitle !== '' &&
    markdownPreviewLine(cleanTitle) === latestPrompt
  const sessionTitle =
    cleanTitle && cleanTitle !== typeLabel && !isDuplicatePrompt ? cleanTitle : null
  return { sessionTitle, latestPrompt }
}

export function simpleWorkspaceChatLines(
  latest: RuntimeWorktreeAgentRow | undefined,
  showChat: boolean
): { sessionTitle: string | null; latestPrompt: string | null } {
  if (!showChat || !latest) {
    return { sessionTitle: null, latestPrompt: null }
  }
  const rawTitle =
    (latest.activity?.listed === true ? latest.activity.title : undefined) ||
    latest.conversationName ||
    latest.displayName ||
    latest.taskTitle
  return resolveSimpleChatLines({ rawTitle, agent: latest })
}
