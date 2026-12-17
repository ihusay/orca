import { agentSessionCurrentContextRows } from '../../../agent-session/conversation-context/agent-session-context-clear'
import { isRootAgentJournalItem } from '../../../agent-session/journal/agent-session-journal-producer'
import type { AgentJournalRenderItem } from '../../../agent-session/journal/agent-session-journal-types'
import { structuredAgentSessionSendBody } from '../../../agent-session/requests/structured-agent-session-send-mutation'
import { mayHoldAgentReferences } from '../../../orchestration/mailbox/orchestration-agent-reference'
import { structuredAgentSessionBlocksTooLarge } from '../../../rpc-contract/structured-agent-session/structured-agent-session-message-params'
import { sliceAtCodeUnitLimit } from '../../../text/surrogate-safe-text-slice'
import { nativeChatMessageCopyText } from '../../transcript/messages/native-chat-message-copy-text'
import type { NativeChatSideChatQuestion } from '../commands/native-chat-side-chat-command'
import { formatNativeChatQuote } from '../quotes/native-chat-quote-selection'

const MAX_QUOTE_CHARS = 4000

/** No finished turn to fork yet. Quote only the latest exchange, never tools or other queued drafts. */
export function withQueuedSideChatContext(
  question: NativeChatSideChatQuestion,
  items: readonly AgentJournalRenderItem[],
  contextFloorSequence: number
): NativeChatSideChatQuestion {
  const current = agentSessionCurrentContextRows(items, [], contextFloorSequence).items
  const quotes: string[] = []
  let replyChars = 0
  for (let index = current.length - 1; index >= 0; index--) {
    const item = current[index]!
    const { body } = item
    if (!isRootAgentJournalItem(item) || body.kind !== 'message') {
      continue
    }
    const user = body.role === 'user'
    if (!user && (body.role !== 'assistant' || replyChars >= MAX_QUOTE_CHARS)) {
      continue
    }
    if (body.from || body.command || body.origin === 'automation-run') {
      break
    }
    const text = nativeChatMessageCopyText(body).trim()
    if (text && !mayHoldAgentReferences(text)) {
      const excerpt = sliceAtCodeUnitLimit(
        text,
        user ? MAX_QUOTE_CHARS : MAX_QUOTE_CHARS - replyChars
      )
      quotes.unshift(`[${body.role}] ${excerpt}${excerpt.length < text.length ? '…' : ''}`)
      replyChars += excerpt.length
    }
    if (user) {
      break
    }
  }
  if (!quotes.length) {
    return question
  }
  const text = formatNativeChatQuote(quotes.join('\n\n')) + question.text
  const { blocks } = structuredAgentSessionSendBody(text, question.attachments)
  return structuredAgentSessionBlocksTooLarge(blocks) ? question : { ...question, text }
}
