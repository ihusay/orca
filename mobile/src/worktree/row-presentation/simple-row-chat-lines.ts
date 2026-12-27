import {
  isOrcaNotePrompt,
  isPromptWrittenByOrca
} from '#shared/agent-status/presentation/orca-written-prompt'
import { isRestartContinuationMessage } from '#shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import { getAgentRowPrimaryText } from '#shared/agent-status/presentation/agent-row-primary-text'
import { formatMobileAgentTypeLabel } from '../../agents/mobile-tui-agents'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { markdownPreviewLine } from '../../components/markdown/parsing/markdown-preview-line'

/** Newest first: a closed workspace shows the first alone. */
export function sessionsByRecency(
  agents: readonly RuntimeWorktreeAgentRow[] | undefined
): RuntimeWorktreeAgentRow[] {
  return [...(agents ?? [])].sort((a, b) => b.updatedAt - a.updatedAt)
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
  /** `mobileAgentHostKey` of its computer, which names its custom agents. */
  agentHost?: string
}): { sessionTitle: string | null; latestPrompt: string | null } {
  const { agent } = args
  const latestPrompt = latestAgentPromptPreview(agent)
  const rawTrimmed = args.rawTitle?.trim() ?? ''
  const cleanTitle =
    rawTrimmed && !isRestartContinuationMessage(rawTrimmed) ? flattenSingleLine(rawTrimmed) : ''
  const typeLabel = formatMobileAgentTypeLabel(agent?.agentType ?? null, args.agentHost)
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
  showChat: boolean,
  agentHost?: string
): { sessionTitle: string | null; latestPrompt: string | null } {
  if (!showChat || !latest) {
    return { sessionTitle: null, latestPrompt: null }
  }
  const rawTitle =
    (latest.activity?.listed === true ? latest.activity.title : undefined) ||
    latest.conversationName ||
    latest.displayName ||
    latest.taskTitle
  return resolveSimpleChatLines({ rawTitle, agent: latest, agentHost })
}
