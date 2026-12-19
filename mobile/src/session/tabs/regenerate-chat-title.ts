import { translate } from '../../i18n/mobile-i18n'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { beginChatTitleRegeneration, endChatTitleRegeneration } from './chat-title-regeneration'
import { callAgentSession } from '../native-chat/agent-session/mobile-structured-agent-session-rpc'

// Naming runs an agent, so the host answers only once it finishes; the desktop waits as long.
const REPLY_TIMEOUT_MS = 180_000

/** "Regenerate title": the chat's host names it again from its latest turns, over any name it has.
 *  `say` hears that it started and why it failed; the new name arrives with the host's titles. */
export async function regenerateChatTitle(
  client: RpcClient,
  sessionId: string,
  say: (message: string) => void,
  /** Reads the new title; the old one keeps its sweep until this ends. */
  onAnswered?: () => Promise<void>
): Promise<void> {
  if (!beginChatTitleRegeneration(sessionId)) {
    return
  }
  say(translate('session.regenerateTitle.running', 'Regenerating title…'))
  const fail = (reason: string | undefined) =>
    say(
      translate('session.regenerateTitle.failed', "Couldn't regenerate the title. {{reason}}", {
        reason: reason ?? ''
      }).trim()
    )
  try {
    const reply = await callAgentSession(
      client,
      'agentSession.regenerateName',
      { sessionId, fromLatest: true },
      REPLY_TIMEOUT_MS,
      { failWhenDisconnected: true }
    )
    if (typeof reply.name !== 'string') {
      fail(reply.error)
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : undefined)
  } finally {
    // The new title is on its way in a read of its own; the caller asks for that.
    await onAnswered?.()
    endChatTitleRegeneration(sessionId)
  }
}
