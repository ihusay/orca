import { errorMessage } from '../../../../../shared/errors/error-message'
import { callRuntimeRpc } from '../../rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

/** Asks the owning host to name the chat again; the status feed carries the outcome. */
export async function regenerateStructuredAgentSessionName(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<boolean> {
  try {
    const result = await callRuntimeRpc<{ accepted: boolean }>(
      target,
      'agentSession.regenerateName',
      { sessionId }
    )
    return result.accepted
  } catch (error) {
    console.warn('[structured-session-naming] regenerate failed', error)
    return false
  }
}

/** Naming runs an agent, so the host answers "Regenerate title" only after it finishes. */
const REGENERATE_TITLE_REPLY_TIMEOUT_MS = 180_000

export type RegenerateTitleOutcome = { name: string } | { error: string } | null

/** "Regenerate title": asks the owning host to retitle the chat from its latest turns; null when
 *  the host has no such chat. */
export async function regenerateStructuredAgentSessionTitleFromLatest(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<RegenerateTitleOutcome> {
  try {
    const result = await callRuntimeRpc<{ accepted: boolean; name?: string; error?: string }>(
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
      : { error: result.error ?? 'The host did not say why.' }
  } catch (error) {
    console.warn('[structured-session-naming] regenerate title from latest failed', error)
    return { error: errorMessage(error) }
  }
}
