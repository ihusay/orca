import type { QueuedMessageTake } from './structured-agent-session-sending-queued-cards'
import { structuredAgentSessionSendBody } from '#shared/agent-session/requests/structured-agent-session-send-mutation'
import type { QueuedMessageCard } from '#shared/agent-session/view/structured-agent-session-queued-cards'
import { queuedMessageSideChatQuestion } from '#shared/native-chat/input/commands/native-chat-side-chat-command'
import type { NativeChatStructuredComposerTransport } from '../composer/submit/native-chat-structured-composer-transport'
import { structuredAgentSessionDraftScopeKey } from '@/store/native-chat/drafts/native-chat-draft-scope'
import { returnMessageToComposer } from '@/lib/agent-session/messaging/structured-delivery/structured-agent-session-message-hand-back'

/** A queued card's "Send to side chat" tool: why it can't run now, or null, and its action. */
export type NativeChatQueuedSideChatTool = { notReadyReason: string | null; onClick: () => void }

/** The chat's `/btw` side chat and the chat whose box takes back a question that didn't go out. */
export type NativeChatQueuedSideChatSource = Pick<
  NativeChatStructuredComposerTransport,
  'sideChat' | 'sessionId'
>

/** Withdraw before sending so the main chat can't also send the card when its turn ends. */
export function nativeChatQueuedSideChatTool(
  card: QueuedMessageCard,
  source: NativeChatQueuedSideChatSource | undefined,
  take: ((messageId: string) => Promise<QueuedMessageTake>) | undefined
): NativeChatQueuedSideChatTool | undefined {
  const sideChat = source?.sideChat?.queued
  const question = queuedMessageSideChatQuestion(card)
  if (!source || !sideChat || !take || !question) {
    return undefined
  }
  const { sessionId } = source
  return {
    notReadyReason: sideChat.notReadyReason,
    onClick: () =>
      void (async () => {
        const taken = await take(card.messageId)
        if (taken === 'kept') {
          return
        }
        let sent = false
        try {
          // Without the host's word the queue may still send the card, so no side chat gets it too;
          // the card may as well be gone, so its text goes back to the box.
          sent = taken === 'taken' && (await sideChat.open(question))
        } finally {
          if (!sent) {
            returnMessageToComposer(
              structuredAgentSessionDraftScopeKey(sessionId),
              `side-chat-${card.messageId}`,
              structuredAgentSessionSendBody(question.text, question.attachments).blocks
            )
          }
        }
      })()
  }
}
