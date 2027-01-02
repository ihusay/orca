import { QuickQuestionParams } from '#shared/rpc-contract/structured-agent-session/structured-agent-session-quick-question-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { defineMethod } from '../../../core'
import { MEMBER_SCOPED } from '../../../callers/rpc-method-callers'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'

export const STRUCTURED_AGENT_SESSION_QUICK_QUESTION_METHODS = [
  defineMethod({
    name: 'agentSession.quickQuestion',
    permission: 'workspace',
    share: 'not-shared',
    // `/btw`; clients offer it where the chat's options report `quickQuestion`.
    callers: { phone: 'execution-host', teammate: MEMBER_SCOPED },
    params: QuickQuestionParams,
    handler: async (
      { sessionId, question, history },
      ctx
    ): Promise<RpcResultByMethod['agentSession.quickQuestion']> => {
      const host = await requireInstalledStructuredHost(ctx, sessionId)
      return host.mutations.askQuickQuestion({ sessionId, question, history, signal: ctx.signal })
    }
  })
]
