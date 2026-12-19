import { errorMessage } from '#shared/errors/error-message'
import { callRuntimeRpc } from '../../rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'

type RegenerateNameOutcome = 'accepted' | 'refused' | 'error'

/** Asks the owning host to name the chat again, distinguishing explicit refusal from transport error. */
export async function regenerateStructuredAgentSessionNameOutcome(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<RegenerateNameOutcome> {
  try {
    const result = await callRuntimeRpc(target, 'agentSession.regenerateName', { sessionId })
    return result.accepted ? 'accepted' : 'refused'
  } catch (error) {
    console.warn('[structured-session-naming] regenerate failed', error)
    return 'error'
  }
}

/** Asks the owning host to name the chat again; the status feed carries the outcome. */
export async function regenerateStructuredAgentSessionName(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<boolean> {
  return (await regenerateStructuredAgentSessionNameOutcome(target, sessionId)) === 'accepted'
}

/** Naming runs an agent, so the host answers "Regenerate title" only after it finishes. */
const REGENERATE_TITLE_REPLY_TIMEOUT_MS = 180_000

/** `answered` is false when the host may still be at it, as after a lost connection. */
export type RegenerateTitleOutcome = { name: string } | { error: string; answered: boolean } | null

/** "Regenerate title": asks the owning host to retitle the chat from its latest turns; null when
 *  the host has no such chat. */
export async function regenerateStructuredAgentSessionTitleFromLatest(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<RegenerateTitleOutcome> {
  try {
    const result = await callRuntimeRpc(
      target,
      'agentSession.regenerateName',
      { sessionId, fromLatest: true },
      { responseTimeoutMs: REGENERATE_TITLE_REPLY_TIMEOUT_MS }
    )
    if (!result.accepted) {
      return null
    }
    return typeof result.name === 'string'
      ? { name: result.name }
      : {
          error: result.error ?? 'The host did not say why.',
          answered: result.error !== undefined
        }
  } catch (error) {
    console.warn('[structured-session-naming] regenerate title from latest failed', error)
    return { error: errorMessage(error), answered: false }
  }
}
