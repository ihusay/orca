import { useMemo } from 'react'
import {
  AGENT_SESSION_QUICK_QUESTION_CALL_TIMEOUT_MS,
  type AgentSessionQuickQuestionExchange,
  type AgentSessionQuickQuestionResult
} from '#shared/agent-session/requests/agent-session-quick-question'
import { AGENT_SESSION_QUICK_QUESTION_RUNTIME_CAPABILITY } from '#shared/agent-session/capabilities/agent-session-runtime-capabilities'
import { useRouteRelaysCapability } from '../../../worktree/execution-hosts/workspace-server-context'
import type { MobileStructuredAgentSessionArgs } from '../agent-session/mobile-structured-agent-session-contract'
import { callAgentSession } from '../agent-session/mobile-structured-agent-session-rpc'

export type MobileStructuredQuickQuestion = {
  request: (
    question: string,
    history: AgentSessionQuickQuestionExchange[],
    signal: AbortSignal
  ) => Promise<AgentSessionQuickQuestionResult>
}

/** `/btw`: the agent's own quick answers, where the chat's host reports them. */
export function useMobileStructuredQuickQuestion(
  session: Pick<MobileStructuredAgentSessionArgs, 'client' | 'sessionId' | 'enabled'>,
  supported: boolean
): MobileStructuredQuickQuestion | null {
  const { client, sessionId, enabled } = session
  const relayed = useRouteRelaysCapability(AGENT_SESSION_QUICK_QUESTION_RUNTIME_CAPABILITY)
  return useMemo(
    () =>
      enabled && relayed && supported && client && sessionId
        ? {
            request: (question, history, signal) =>
              callAgentSession(
                client,
                'agentSession.quickQuestion',
                { sessionId, question, history },
                AGENT_SESSION_QUICK_QUESTION_CALL_TIMEOUT_MS,
                { signal, failWhenDisconnected: true }
              )
          }
        : null,
    [client, enabled, relayed, sessionId, supported]
  )
}
