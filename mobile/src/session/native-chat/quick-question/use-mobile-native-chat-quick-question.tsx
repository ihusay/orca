import { useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { Keyboard } from 'react-native'
import { tuiAgentDisplayName } from '#shared/agent-launch/catalog/tui-agent-display-names'
import {
  isNativeChatQuickQuestionDraft,
  nativeChatQuickQuestionMove,
  nativeChatSideChatCommandToken,
  parseNativeChatSideChatDraft
} from '#shared/native-chat/input/commands/native-chat-side-chat-command'
import {
  isQuickQuestionTooLong,
  quickQuestionIsAskedInSideChat,
  quickQuestionsForSideChat
} from '#shared/native-chat/input/quick-question/native-chat-quick-question-entries'
import { subscribeToNothing } from '#shared/collections/subscribe-to-nothing'
import { MobileDictationHostContext } from '../../../dictation/mobile-dictation-host-context'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import type { MobileNativeChatStructuredComposer } from '../composer/commands/mobile-native-chat-structured-composer'
import { readMobileNativeChatSkillOrigin } from '../composer/drafts/mobile-native-chat-draft-store'
import { MobileNativeChatForkContext } from '../history/use-mobile-native-chat-fork'
import {
  askMobileQuickQuestion,
  closeMovedMobileQuickQuestion,
  openMobileQuickQuestion,
  useMobileQuickQuestionCard
} from './mobile-native-chat-quick-question-store'
import { MobileNativeChatQuickQuestionCard } from './MobileNativeChatQuickQuestionCard'
import { useMobileQuickQuestionSpeaking } from './use-mobile-quick-question-speaking'

/** `/btw` on a structured chat's composer: it opens a card with a box of its own, so the chat's box
 *  only ever writes to the chat. */
export function useMobileNativeChatQuickQuestion(input: {
  structured: MobileNativeChatStructuredComposer | null
  /** Quick answers are on offer now, beside the side chats they can move to. */
  offered: boolean
  agent: string | null
  isWorking: boolean
  editing: boolean
  sendSurfaceId: string
  /** The chat's box holds images or files, or is taking one in: a quick question can't carry them. */
  attached: boolean
  clearDraft: () => void
}): {
  /** A `/btw ` typed, picked or pasted in the chat's box moves to the card with the words after it;
   *  false leaves the draft to the chat. */
  take: (draft: string) => boolean
  /** The draft is `/btw ` and its words, which `take` moves or Send says why not. */
  isQuestion: (draft: string) => boolean
  /** Asks a sent `/btw question`, or opens the card for a bare one; false leaves the draft to the chat. */
  consume: (draft: string) => boolean
  card: ReactNode
} {
  const { agent, sendSurfaceId: key, clearDraft } = input
  const structured = input.editing ? null : input.structured
  const t = useMobileTranslation()
  const fork = useContext(MobileNativeChatForkContext)
  const card = useMobileQuickQuestionCard(key)
  const dictation = useContext(MobileDictationHostContext)
  const isSpeaking = useMobileQuickQuestionSpeaking()
  const readOffer = () => fork?.sideChatOffer() ?? 'hidden'
  const sideChatOffer = useSyncExternalStore(
    fork?.subscribe ?? subscribeToNothing,
    readOffer,
    readOffer
  )
  const offered = structured !== null && input.offered
  const quickQuestion = structured?.quickQuestion ?? null
  // A picked skill of the same name is the agent's.
  const isCommand = (draft: string): boolean =>
    offered &&
    isNativeChatQuickQuestionDraft(draft) &&
    readMobileNativeChatSkillOrigin(key) !== nativeChatSideChatCommandToken(draft)

  const sideChatRefusal = (): string | null => {
    switch (fork?.sideChatRefusal()) {
      case 'pending':
        return t('components.native-chat.fork.pending', 'Forking this chat…')
      case 'working':
        return t(
          'components.native-chat.sideChat.replyRunning',
          'Available when this reply finishes.'
        )
      case 'none':
        return t('components.native-chat.sideChat.noReply', 'Available after the first reply.')
      case null:
      case undefined:
        return null
    }
  }

  const carried = t(
    'components.native-chat.quickQuestion.carried',
    'From the quick questions in the other chat:'
  )
  const asksInSideChat = useMemo(
    () => card !== null && quickQuestionIsAskedInSideChat(carried, card.entries, card.text),
    [card, carried]
  )
  /** Says why it can't, or null once it is on its way. */
  const openSideChat = (): string | null => {
    const refused = sideChatRefusal()
    if (refused !== null || !fork || !card) {
      return refused
    }
    const moved = quickQuestionsForSideChat(carried, card.entries, card.text)
    // Answers and unsent words wait in the new chat's box: nothing is sent for the person.
    const carry = moved.asks ? { question: moved.text } : { draft: moved.text }
    void fork.openSideChat(carry).then((opened) => {
      // Words still being spoken into it have not moved.
      if (opened && !isSpeaking(card.id)) {
        closeMovedMobileQuickQuestion(card)
      }
    })
    return null
  }

  /** Words said into the chat's box end there rather than run on, unseen, under the card. */
  const endChatRecording = (): void => {
    if (isSpeaking(key)) {
      dictation?.stop()
    }
  }

  const take = (draft: string): boolean => {
    const words = isCommand(draft) ? nativeChatQuickQuestionMove(draft) : null
    // Send says why a draft with attachments stays.
    if (words === null || input.attached) {
      return false
    }
    endChatRecording()
    openMobileQuickQuestion(key, { words, writes: true })
    clearDraft()
    return true
  }

  return {
    take,
    isQuestion: (draft) => isCommand(draft) && nativeChatQuickQuestionMove(draft) !== null,
    consume: (draft) => {
      if (!isCommand(draft)) {
        return false
      }
      if (input.attached) {
        structured?.onCommandNotice?.(
          t(
            'components.native-chat.quickQuestion.textOnly',
            'Quick questions take text only. Remove attachments, then send it again.'
          )
        )
        return true
      }
      const question = parseNativeChatSideChatDraft(draft)?.question ?? ''
      const asks =
        question !== '' &&
        !isQuickQuestionTooLong(question) &&
        !card?.entries.some((entry) => entry.state === 'asking')
      // While another is answered, or when it is too long, the words wait in the card's box.
      const { id } = openMobileQuickQuestion(key, { words: asks ? '' : question, writes: !asks })
      if (asks) {
        askMobileQuickQuestion(id, quickQuestion, question)
        Keyboard.dismiss()
      }
      clearDraft()
      return true
    },
    card: structured ? (
      <MobileNativeChatQuickQuestionCard
        card={card}
        quickQuestion={quickQuestion}
        agentLabel={(agent ? tuiAgentDisplayName(agent) : null) ?? agent ?? ''}
        isWorking={input.isWorking}
        onExpand={endChatRecording}
        onSideChat={sideChatOffer === 'hidden' ? undefined : openSideChat}
        asksInSideChat={asksInSideChat}
      />
    ) : null
  }
}
