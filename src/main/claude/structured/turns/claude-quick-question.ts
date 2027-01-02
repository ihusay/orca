import { AGENT_SESSION_QUICK_QUESTION_ANSWER_TIMEOUT_MS } from '#shared/agent-session/requests/agent-session-quick-question'
import type { StructuredAgentSessionQuickQuestion } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import { ClaudeControlRequestTimeoutError } from '../../sdk-transport/claude-agent-sdk-control-requests'
import type { ClaudeSession } from '../claude-structured-session-state'

const TOOK_TOO_LONG = 'Claude took too long to answer. Try again, or ask it in a side chat.'

/** Claude's own `/btw`: answered from the chat's context with no tools, and kept in no transcript. */
export function claudeQuickQuestion(
  session: (sessionId: string) => Pick<ClaudeSession, 'connection'>
): StructuredAgentSessionQuickQuestion {
  return async ({ sessionId, question, history, signal }) => {
    const { askSideQuestion } = session(sessionId).connection
    const asked = askSideQuestion?.(question, {
      history: history.map((exchange) => ({
        question: exchange.question,
        response: exchange.answer
      })),
      timeoutMs: AGENT_SESSION_QUICK_QUESTION_ANSWER_TIMEOUT_MS,
      ...(signal ? { signal } : {})
    })
    return (
      asked?.catch((error: unknown) => {
        // The request's own name would mean nothing on the card.
        throw error instanceof ClaudeControlRequestTimeoutError ? new Error(TOOK_TOO_LONG) : error
      }) ?? null
    )
  }
}
