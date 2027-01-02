import { useCallback, useContext, useEffect, useMemo } from 'react'
import {
  abortQuickQuestions,
  addToQuickQuestion,
  answeredQuickQuestions,
  askQuickQuestion,
  NO_QUICK_QUESTIONS,
  quickQuestionIsAskedInSideChat,
  quickQuestionsForSideChat,
  type NativeChatQuickQuestionEntries
} from '#shared/native-chat/input/quick-question/native-chat-quick-question-entries'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { useTranslate } from '@/i18n/use-translate'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { appendToNativeChatComposerDraft } from '@/store/native-chat/drafts/native-chat-composer-draft-store'
import { structuredAgentSessionDraftScopeKey } from '@/store/native-chat/drafts/native-chat-draft-scope'
import type { NativeChatSideChat } from '../messages/actions/use-native-chat-side-chat'
import {
  NativeChatViewTabContext,
  onNativeChatViewTabRelease,
  useNativeChatViewGuard
} from '../pane/ownership/native-chat-view-memory'

/** `/btw` here: a card of questions and answers, with a box of its own, that lives only as long as it
 *  stays open. */
export type NativeChatQuickQuestion = {
  isOpen: boolean
  /** Oldest first. */
  entries: NativeChatQuickQuestionEntries
  /** The card's own unsent words, which never touch the chat's draft. */
  text: string
  setText: (text: string) => void
  /** Set when `/btw` opened the card, until its box has taken the focus. */
  wantsFocus: boolean
  tookFocus: () => void
  /** Opens the card, or returns to it, with `words` added to its box. */
  open: (words: string) => void
  /** Asks in the open card; while it is answering, the question waits in its box. */
  ask: (question: string) => void
  /** Asks what its box holds. */
  submit: () => void
  retry: () => void
  /** Drops only the question being answered; its words return to an empty box. */
  cancel: () => void
  /** Closes the card and forgets everything in it. */
  close: () => void
  /** Why no side chat can start now. */
  sideChatNotReadyReason: string | null
  /** Moving to a side chat asks the failed question there, rather than leaving it in the box. */
  asksInSideChat: boolean
  /** Moves the card's answers to a saved side chat's message box; a failed question is asked there. */
  moveToSideChat: () => Promise<{ refused: string } | null>
}

type QuickQuestionCard = Pick<NativeChatQuickQuestion, 'isOpen' | 'entries' | 'text' | 'wantsFocus'>

const CLOSED: QuickQuestionCard = {
  isOpen: false,
  entries: NO_QUICK_QUESTIONS,
  text: '',
  wantsFocus: false
}

/** Offered only beside a side chat: that is where a quick question that outgrows the card goes. */
export function useNativeChatQuickQuestion(args: {
  sessionId: string
  target: RuntimeClientTarget
  /** The chat's host reports that its agent gives quick answers. */
  supported: boolean
  sideChat: NativeChatSideChat | undefined
}): NativeChatQuickQuestion | undefined {
  const { sessionId, target, supported, sideChat } = args
  const t = useTranslate()
  const [card, setCard, readCard] = useNativeChatViewGuard('quick-question', CLOSED)
  const tab = useContext(NativeChatViewTabContext)
  // Only a view that lives with no tab gives up its question when it goes; see `ask` for the rest.
  useEffect(
    () => (tab ? undefined : () => abortQuickQuestions(readCard().entries)),
    [readCard, tab]
  )

  /** Words still landing in a card that closed are gone with it. */
  const change = useCallback(
    (next: Partial<QuickQuestionCard>) =>
      setCard((current) => (current.isOpen ? { ...current, ...next } : current)),
    [setCard]
  )

  const open = useCallback(
    (words: string) =>
      setCard((current) => ({
        isOpen: true,
        entries: current.entries,
        text: addToQuickQuestion(current.text, words),
        wantsFocus: true
      })),
    [setCard]
  )

  const ask = useCallback(
    (question: string): boolean =>
      askQuickQuestion(
        { read: () => readCard().entries, write: (next) => change({ entries: next }) },
        question,
        (history, signal) => {
          // A hidden view may be released mid-answer and come back to it; only a closed tab gives up.
          const tabClosed = new AbortController()
          const settled = tab && onNativeChatViewTabRelease(tab, () => tabClosed.abort())
          return callStructuredAgentSession(
            target,
            'agentSession.quickQuestion',
            { sessionId, question, history },
            { signal: AbortSignal.any([signal, tabClosed.signal]), abortableLocal: true }
          ).finally(() => settled?.())
        }
      ),
    [change, readCard, sessionId, tab, target]
  )

  const submit = useCallback(() => {
    const question = readCard().text.trim()
    if (question && ask(question)) {
      change({ text: '' })
    }
  }, [ask, change, readCard])

  const close = useCallback(() => {
    const { entries: dropped } = readCard()
    setCard(CLOSED)
    abortQuickQuestions(dropped)
  }, [readCard, setCard])

  const cancel = useCallback(() => {
    const { entries: held, text } = readCard()
    const asked = held.find((entry) => entry.state === 'asking')
    change({
      entries: answeredQuickQuestions(held),
      text: text.trim() ? text : (asked?.question ?? ''),
      wantsFocus: true
    })
    abortQuickQuestions(held)
  }, [change, readCard])

  const retry = useCallback(() => {
    const failed = readCard().entries.at(-1)
    if (failed?.state === 'failed') {
      ask(failed.question)
      // Its button goes with the failure, and would take the focus out of the card.
      change({ wantsFocus: true })
    }
  }, [ask, change, readCard])

  const carried = t(
    'components.native-chat.quickQuestion.carried',
    'From the quick questions in the other chat:'
  )
  const asksInSideChat = useMemo(
    () => quickQuestionIsAskedInSideChat(carried, card.entries, card.text),
    [card.entries, card.text, carried]
  )
  const moveToSideChat = useCallback(async (): Promise<{ refused: string } | null> => {
    const moving = readCard()
    if (!sideChat || moving.entries.length === 0) {
      return null
    }
    const moved = quickQuestionsForSideChat(carried, moving.entries, moving.text)
    const result = await sideChat.open(moved.asks ? moved.text : '')
    if ('refused' in result) {
      return result
    }
    if (!result.started) {
      return null
    }
    if (!moved.asks && result.sessionId) {
      // Waits in the new chat's box: the person adds what they want next, and nothing is sent for them.
      appendToNativeChatComposerDraft(structuredAgentSessionDraftScopeKey(result.sessionId), {
        text: moved.text,
        images: []
      })
    }
    // Only what moved closes: words or a question added meanwhile stay.
    const now = readCard()
    if (now.entries === moving.entries && now.text === moving.text) {
      close()
    }
    return null
  }, [carried, close, readCard, sideChat])

  const sideChatNotReadyReason = sideChat?.notReadyReason ?? null
  const offered = supported && sideChat !== undefined
  return useMemo(
    () =>
      // An open card outlasts a moment when the host's support is being re-read.
      offered || (card.isOpen && sideChat)
        ? {
            ...card,
            setText: (text) => change({ text }),
            tookFocus: () => change({ wantsFocus: false }),
            open,
            ask: (question) => {
              if (!ask(question)) {
                open(question)
              }
            },
            submit,
            retry,
            cancel,
            close,
            sideChatNotReadyReason,
            asksInSideChat,
            moveToSideChat
          }
        : undefined,
    [
      ask,
      asksInSideChat,
      cancel,
      card,
      change,
      close,
      moveToSideChat,
      offered,
      open,
      retry,
      sideChat,
      sideChatNotReadyReason,
      submit
    ]
  )
}
