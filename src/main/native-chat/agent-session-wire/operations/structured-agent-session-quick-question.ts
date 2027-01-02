import type {
  AgentSessionQuickQuestionExchange,
  AgentSessionQuickQuestionResult
} from '#shared/agent-session/requests/agent-session-quick-question'
import { errorMessage } from '#shared/errors/error-message'
import type { StructuredAgentSessionAttachContext } from '../acquisition/structured-agent-session-attach-context'
import type { StructuredAgentSessionHostSession } from '../host/structured-agent-session-host-types'
import { startStructuredAgentSessionAgentForOperation } from '../startup/structured-agent-session-agent-start'

const AGENT_STOPPED = 'The agent stopped before it could answer. Try again.'

/** Answers beside the running turn: outside the mutation queue, and never in the journal. */
export async function askStructuredAgentSessionQuickQuestion(
  context: StructuredAgentSessionAttachContext,
  input: {
    sessionId: string
    question: string
    history: readonly AgentSessionQuickQuestionExchange[]
    signal?: AbortSignal
  }
): Promise<AgentSessionQuickQuestionResult> {
  const { sessionId, question, history, signal } = input
  const { agents, store } = context.deps
  const record = store.getRecord(sessionId)
  const quick = record && agents.registration(record.provider)?.adapter.quickQuestion
  if (!quick) {
    return { status: 'unsupported' }
  }
  // Held from before the start, so no account switch stops the agent between the two.
  return context.runtimeState.holdForQuickQuestion(sessionId, async () => {
    let child: StructuredAgentSessionHostSession['child'] | undefined
    try {
      const started = await startStructuredAgentSessionAgentForOperation(context, sessionId)
      if (!started.ok) {
        return { status: 'failed', message: started.refusal.message }
      }
      signal?.throwIfAborted()
      context.sessions.touch(sessionId)
      child = context.sessions.get(sessionId)?.child
      const answer = await quick({ sessionId, question, history, ...(signal ? { signal } : {}) })
      return answer?.trim() ? { status: 'answered', answer } : { status: 'failed' }
    } catch (error) {
      // The caller left: nobody reads this answer.
      if (signal?.aborted) {
        return { status: 'failed' }
      }
      // A crash fails the request before the chat's record of its agent changes.
      const exit = child?.exitObservation?.()
      const stopped =
        child &&
        (context.sessions.get(sessionId)?.child !== child ||
          child.close ||
          exit?.rootExited ||
          exit?.observedAt !== undefined)
      return { status: 'failed', message: stopped ? AGENT_STOPPED : errorMessage(error) }
    }
  })
}
