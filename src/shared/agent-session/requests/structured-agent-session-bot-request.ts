import type { AgentJournalRenderItem } from '../journal/agent-session-journal-types'
import { isRootAgentJournalItem } from '../journal/agent-session-journal-producer'
import {
  normalizePromptField,
  normalizeStatusPromptField
} from '../../agent-status/contracts/agent-status-field-normalization'
import { isPromptWrittenByOrca } from '../../agent-status/presentation/orca-written-prompt'
import { latestStructuredAgentSessionPrompt } from './structured-agent-session-latest-request'
import { isStructuredAgentSessionCommandEntry } from './structured-agent-session-command-entry'

/** Who sent a bot chat's newest request: a person (named when a connector says who), or an
 *  automation by its name. Null: the chat holds only Orca's own messages. */
export type StructuredAgentSessionBotRequest =
  | { from: 'person'; text: string; name?: string }
  | { from: 'automation'; name: string }

/** Who a chat's newest messages are from, when that is not simply its `latestPrompt`. */
export type StructuredAgentSessionLatestSenders = {
  /** A bot's chat only: who sent its newest request, skipping Orca's own messages; null if none did. Older hosts omit it. */
  botLatestRequest?: StructuredAgentSessionBotRequest | null
  /** The newest message a person wrote, only when `latestPrompt` is another sender's (an agent's mail,
   *  an automation, Orca itself); null if nobody wrote one. Older hosts omit it. */
  latestUserPrompt?: string | null
}

// Messages Orca writes itself: a new bot's kickoff, a setup card's click, a hand-over, a restart's resume.
const ORCA_ORIGINS: ReadonlySet<string> = new Set([
  'bot-created',
  'card-answer',
  'took-over',
  'restart-continuation'
])

/** The newest request a person or an automation sent, reading user messages newest first. `peopleOnly`
 *  reads it as `latestPrompt` does, without attachment paths. */
export function structuredAgentSessionBotRequest(
  usersNewestFirst: Iterable<AgentJournalRenderItem>,
  peopleOnly = false
): StructuredAgentSessionBotRequest | null {
  for (const item of usersNewestFirst) {
    const { body } = item
    if (
      body.kind !== 'message' ||
      body.role !== 'user' ||
      !isRootAgentJournalItem(item) ||
      isStructuredAgentSessionCommandEntry(body) ||
      // Another agent's mail, not a request to this bot.
      body.from !== undefined ||
      (body.origin !== undefined && ORCA_ORIGINS.has(body.origin))
    ) {
      continue
    }
    if (body.origin === 'automation-run') {
      const name = body.automationRun?.automation.name.trim()
      if (name && !peopleOnly) {
        return { from: 'automation', name }
      }
      continue
    }
    const prompt = latestStructuredAgentSessionPrompt([item])
    const text = peopleOnly ? normalizeStatusPromptField(prompt) : normalizePromptField(prompt)
    if (!text || (peopleOnly && isPromptWrittenByOrca(text))) {
      continue
    }
    const name = body.origin === 'connector' ? body.asker?.name?.trim() : undefined
    return { from: 'person', text, ...(name ? { name } : {}) }
  }
  return null
}

/** `latestUserPrompt` for a chat whose newest prompt is `latestPrompt`. */
export function structuredAgentSessionLatestUserPrompt(
  usersNewestFirst: Iterable<AgentJournalRenderItem>,
  latestPrompt: string
): Pick<StructuredAgentSessionLatestSenders, 'latestUserPrompt'> {
  const newest = structuredAgentSessionBotRequest(usersNewestFirst, true)
  const text = newest?.from === 'person' ? newest.text : null
  return text === latestPrompt || (text === null && !latestPrompt) ? {} : { latestUserPrompt: text }
}

/** The same over a chat's rows in journal order. */
export function structuredAgentSessionBotRequestOf(
  items: readonly AgentJournalRenderItem[]
): StructuredAgentSessionBotRequest | null {
  return structuredAgentSessionBotRequest(newestFirst(items))
}

export function* newestFirst(
  items: readonly AgentJournalRenderItem[]
): Iterable<AgentJournalRenderItem> {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    yield items[index]!
  }
}
