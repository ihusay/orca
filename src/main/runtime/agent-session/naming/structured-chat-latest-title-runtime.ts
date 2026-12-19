import type { AgentSessionConversationOutline } from '../../../../shared/agent-session/view/messages/agent-session-conversation-outline'
import type { AgentJournalCursor } from '../../../../shared/agent-session/journal/agent-session-journal-identity'
import { agentSessionContextFloorSequence } from '../../../../shared/agent-session/conversation-context/agent-session-context-clear'
import { isTuiAgentEnabled } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { chatNamingFailure } from '../../../../shared/text-generation/chat-naming-failure-copy'
import type { StructuredChatNameGeneration } from '../../../native-chat/conversation-naming/structured-chat-naming-types'

const RECENT_TURNS_FOR_TITLE = 8
const FALLBACK_ERROR_LIMIT = 600

/** Host naming agents "Regenerate title" tries, in order, when the chat's own agent can't name it. */
export const REGENERATE_TITLE_FALLBACK_AGENTS: readonly TuiAgent[] = ['claude', 'codex']

type TitleTurn = { key: string; asks: string[]; reply?: string }

/**
 * The newest turns since the chat's latest `/clear`, as `User:` / `Assistant:` lines, oldest
 * first. Messages steered into one running turn share its reply, so they are one turn here.
 */
export function recentTurnsTranscript(
  outline: AgentSessionConversationOutline,
  contextFloor: AgentJournalCursor | null
): string {
  const floor = agentSessionContextFloorSequence(contextFloor ?? undefined, outline.cursor.epoch)
  const turns: TitleTurn[] = []
  for (const entry of outline.entries) {
    if (entry.sequence <= floor) {
      continue
    }
    const key = entry.turnKey ?? entry.itemId
    const ask = entry.preview.trim()
    const reply = entry.reply?.trim() || undefined
    const last = turns.at(-1)
    if (last?.key === key) {
      if (ask) {
        last.asks.push(ask)
      }
      last.reply ??= reply
      continue
    }
    turns.push({ key, asks: ask ? [ask] : [], reply })
  }
  return turns
    .slice(-RECENT_TURNS_FOR_TITLE)
    .flatMap((turn) => [
      ...turn.asks.map((ask) => `User: ${ask}`),
      ...(turn.reply ? [`Assistant: ${turn.reply}`] : [])
    ])
    .join('\n\n')
}

/** One naming agent's try: its result, or `unavailable` when it cannot run on this host. */
export type FallbackNamingAttempt = (
  agent: TuiAgent
) => Promise<StructuredChatNameGeneration | 'unavailable'>

/**
 * Names with the first fallback agent that succeeds, skipping disabled ones. An agent that is not
 * installed, signed out or failing only shows up when it runs, so each one is tried in turn.
 */
export async function nameWithFallbackAgents(
  disabledAgents: Iterable<unknown> | null | undefined,
  attempt: FallbackNamingAttempt,
  agents: readonly TuiAgent[] = REGENERATE_TITLE_FALLBACK_AGENTS
): Promise<StructuredChatNameGeneration> {
  const disabled = disabledAgents ? [...disabledAgents] : []
  const errors: string[] = []
  for (const agent of agents) {
    if (!isTuiAgentEnabled(agent, disabled)) {
      continue
    }
    const result = await attempt(agent)
    if (result === null) {
      return null
    }
    if (result === 'unavailable') {
      errors.push(`${agent}: not available on this host`)
      continue
    }
    if ('name' in result && result.name) {
      return result
    }
    errors.push(`${agent}: ${'error' in result ? result.error : 'returned no name'}`)
  }
  if (errors.length === 0) {
    return chatNamingFailure('noAgentAvailable')
  }
  const detail = `No naming agent could title this chat (${errors.join('; ')})`
  return {
    error:
      detail.length > FALLBACK_ERROR_LIMIT ? `${detail.slice(0, FALLBACK_ERROR_LIMIT)}…` : detail
  }
}
