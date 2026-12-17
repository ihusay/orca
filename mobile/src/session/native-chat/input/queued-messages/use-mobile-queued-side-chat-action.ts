import { useContext, useSyncExternalStore } from 'react'
import { MessageSquareShare } from 'lucide-react-native'
import type { ActionSheetAction } from '../../../../components/sheets/ActionSheetModal'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { MobileNativeChatForkContext } from '../../history/use-mobile-native-chat-fork'
import type { MobileQueuedMessageCard } from './mobile-structured-queued-message-cards'
import type { MobileQueuedCardActions } from './mobile-queued-card-actions'
import { queuedMessageSideChatQuestion } from '#shared/native-chat/input/commands/native-chat-side-chat-command'

const NO_SUBSCRIBE = () => () => {}

/** Withdraw the card before sending it so the main chat can't also send it when its turn ends. */
export function useMobileQueuedSideChatActions(
  cards: readonly MobileQueuedMessageCard[] | undefined,
  menuFor: string | null,
  { busyIds, run }: MobileQueuedCardActions,
  onDelete: ((messageId: string, onUnconfirmed?: () => void) => Promise<boolean>) | undefined
): ActionSheetAction[] {
  const t = useMobileTranslation()
  const fork = useContext(MobileNativeChatForkContext)
  const offer = useSyncExternalStore(
    fork?.subscribe ?? NO_SUBSCRIBE,
    () => fork?.sideChatOffer() ?? 'hidden'
  )
  const card = cards?.find((card) => card.messageId === menuFor)
  const question = card && queuedMessageSideChatQuestion(card)
  if (!fork || !onDelete || !card || !question || offer === 'hidden') {
    return []
  }
  return [
    {
      id: 'sendToSideChat',
      label: t('chat.queuedMessages.sendToSideChat', 'Send to side chat'),
      icon: MessageSquareShare,
      disabled: offer !== 'available' || busyIds.has(card.messageId),
      closeBeforePress: true,
      onPress: () =>
        void run(
          card.messageId,
          (messageId) =>
            fork.sendToSideChat(question, (onUnconfirmed) => onDelete(messageId, onUnconfirmed)),
          undefined,
          'more'
        )
    }
  ]
}
