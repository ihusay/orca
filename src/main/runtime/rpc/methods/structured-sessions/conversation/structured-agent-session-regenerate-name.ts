// Accept rename retries now; status stream reports the resulting name or failure. A fromLatest
// request ("Regenerate title") resolves with its outcome instead.

import { defineLayoutWriteMethod } from '../../../layout-write-method'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'
import { RegenerateNameParams } from '#shared/rpc-contract/structured-agent-session/structured-agent-session-rename-params'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'

export const STRUCTURED_AGENT_SESSION_REGENERATE_NAME_METHODS = [
  defineLayoutWriteMethod({
    name: 'agentSession.regenerateName',
    permission: 'workspace',
    share: 'not-shared',
    // Phones gate on agent-session.regenerate-title.phone.v1.
    callers: { phone: 'execution-host', teammate: { class: 'scoped', hostWindow: 'none' } },
    params: RegenerateNameParams,
    handler: async (params, ctx): Promise<RpcResultByMethod['agentSession.regenerateName']> => {
      const host = await requireInstalledStructuredHost(ctx, params.sessionId)
      if (params.fromLatest !== true) {
        return { accepted: host.mutations.regenerateConversationName(params.sessionId) }
      }
      // "Regenerate title" answers with its outcome, so the person sees the name or the reason.
      const outcome = await host.mutations.regenerateLatestTitle(params.sessionId)
      return outcome ? { accepted: true, ...outcome } : { accepted: false }
    }
  })
]
