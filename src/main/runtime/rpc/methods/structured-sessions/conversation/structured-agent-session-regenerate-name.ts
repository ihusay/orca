// Accept rename retries now; status stream reports the resulting name or failure. A fromLatest
// request ("Regenerate title") resolves with its outcome instead.

import { defineLayoutWriteMethod } from '../../../layout-write-method'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'
import '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-continue-params'
import { RegenerateNameParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-rename-params'
import '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-queued-edit-params'

export const STRUCTURED_AGENT_SESSION_REGENERATE_NAME_METHODS = [
  defineLayoutWriteMethod({
    name: 'agentSession.regenerateName',
    permission: 'workspace',
    share: 'not-shared',
    params: RegenerateNameParams,
    handler: async (params, ctx) => {
      const host = await requireInstalledStructuredHost(ctx, params.sessionId)
      if (params.fromLatest !== true) {
        return { accepted: host.regenerateConversationName(params.sessionId) }
      }
      // "Regenerate title" answers with its outcome, so the person sees the name or the reason.
      const outcome = await host.regenerateLatestTitle(params.sessionId)
      return outcome ? { accepted: true, ...outcome } : { accepted: false }
    }
  })
]
