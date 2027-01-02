import { useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'
import {
  abortQuickQuestions,
  addToQuickQuestion,
  answeredQuickQuestions,
  askQuickQuestion,
  NO_QUICK_QUESTIONS,
  type NativeChatQuickQuestionEntries
} from '#shared/native-chat/input/quick-question/native-chat-quick-question-entries'
import type { MobileStructuredQuickQuestion } from './use-mobile-structured-quick-question'

/** A chat's open `/btw`: its answers and its own unsent words, which never touch the chat's draft. */
export type MobileQuickQuestionCard = {
  /** Words still being spoken find the card by this, even after its tab is reopened. */
  readonly id: string
  readonly entries: NativeChatQuickQuestionEntries
  readonly text: string
  /** False while it waits as a strip over the message box. */
  readonly shown: boolean
  /** Opened to write in, so its box takes the keyboard. */
  readonly writes: boolean
}

const SCOPE_PREFIX = 'quick-question:'
// Module scope, so a card outlives a switch to another chat as the draft does; never saved.
const cards = new Map<string, MobileQuickQuestionCard>()
const listeners = createListenerSet()
let lastCard = 0

/** Whether a dictation goes to a quick question, which nothing may keep. */
export const isMobileQuickQuestionScope = (scope: string): boolean => scope.startsWith(SCOPE_PREFIX)

const keyOf = (id: string): string | undefined => {
  for (const [key, card] of cards) {
    if (card.id === id) {
      return key
    }
  }
  return undefined
}

/** Its words were for a card that is gone, which took everything with it: nothing may keep them. */
export const isClosedMobileQuickQuestion = (scope: string): boolean =>
  isMobileQuickQuestionScope(scope) && keyOf(scope) === undefined

export function useIsClosedMobileQuickQuestion(scope: string | null): boolean {
  const read = () => scope !== null && isClosedMobileQuickQuestion(scope)
  return useSyncExternalStore(listeners.subscribe, read, read)
}

/** False when the card closed meanwhile. */
function changeCard(
  id: string,
  change: (card: MobileQuickQuestionCard) => Partial<MobileQuickQuestionCard>
): boolean {
  const key = keyOf(id)
  const card = key === undefined ? undefined : cards.get(key)
  if (key === undefined || !card) {
    return false
  }
  cards.set(key, { ...card, ...change(card) })
  listeners.notify()
  return true
}

export function useMobileQuickQuestionCard(key: string): MobileQuickQuestionCard | null {
  const read = () => cards.get(key) ?? null
  return useSyncExternalStore(listeners.subscribe, read, read)
}

/** Shows the chat's card, a new one if none is open, with `words` added to its box. */
export function openMobileQuickQuestion(
  key: string,
  { words = '', writes }: { words?: string; writes: boolean }
): MobileQuickQuestionCard {
  const open = cards.get(key)
  const card = {
    id: open?.id ?? `${SCOPE_PREFIX}${++lastCard}`,
    entries: open?.entries ?? NO_QUICK_QUESTIONS,
    text: addToQuickQuestion(open?.text ?? '', words),
    shown: true,
    writes
  }
  cards.set(key, card)
  listeners.notify()
  return card
}

export function writeMobileQuickQuestion(id: string, edit: (text: string) => string): boolean {
  return changeCard(id, ({ text }) => ({ text: edit(text) }))
}

/** Puts the card away as a strip; one with nothing in it, and no words still on their way, just closes. */
export function minimizeMobileQuickQuestion(id: string, awaitsWords: boolean): void {
  changeCard(id, () => ({ shown: false }))
  const card = cards.get(keyOf(id) ?? '')
  if (!awaitsWords && card && card.entries.length === 0 && !card.text.trim()) {
    closeMobileQuickQuestion(id)
  }
}

/** To read, not to write: the keyboard would cover the answer. */
export function expandMobileQuickQuestion(id: string): void {
  changeCard(id, () => ({ shown: true, writes: false }))
}

/** False while another question is being answered. */
export function askMobileQuickQuestion(
  id: string,
  quickQuestion: MobileStructuredQuickQuestion | null,
  question: string
): boolean {
  return askQuickQuestion(
    {
      read: () => cards.get(keyOf(id) ?? '')?.entries ?? NO_QUICK_QUESTIONS,
      write: (entries) => changeCard(id, () => ({ entries }))
    },
    question,
    (history, signal) =>
      // Lost while the card was open, as on a dropped connection: the card says so.
      quickQuestion?.request(question, history, signal) ??
      Promise.resolve({ status: 'unsupported' })
  )
}

/** Drops only the unanswered question, whose words return to an empty box. */
export function cancelMobileQuickQuestion(id: string): void {
  changeCard(id, ({ entries, text }) => {
    abortQuickQuestions(entries)
    const asking = entries.find((entry) => entry.state === 'asking')
    return {
      entries: answeredQuickQuestions(entries),
      text: text.trim() ? text : (asking?.question ?? '')
    }
  })
}

/** Closes the card and forgets everything in it. */
export function closeMobileQuickQuestion(id: string): void {
  dropMobileQuickQuestion(keyOf(id) ?? '')
}

/** Closes the card only if it still holds just what moved elsewhere. */
export function closeMovedMobileQuickQuestion(moved: MobileQuickQuestionCard): void {
  const card = cards.get(keyOf(moved.id) ?? '')
  if (card && card.entries === moved.entries && card.text === moved.text) {
    closeMobileQuickQuestion(moved.id)
  }
}

/** The card goes with its chat to a reopened tab; one already open there stays, and takes the words. */
export function moveMobileQuickQuestion(from: string, to: string): void {
  const moved = cards.get(from)
  if (!moved || from === to) {
    return
  }
  const held = cards.get(to)
  cards.delete(from)
  if (held) {
    abortQuickQuestions(moved.entries)
  }
  cards.set(to, held ? { ...held, text: addToQuickQuestion(held.text, moved.text) } : moved)
  listeners.notify()
}

/** The chat's tab is gone, and the card with it. */
export function dropMobileQuickQuestion(key: string): void {
  const card = cards.get(key)
  if (card) {
    cards.delete(key)
    abortQuickQuestions(card.entries)
    listeners.notify()
  }
}

export function dropMobileQuickQuestionsExcept(
  prefix: string,
  retained: ReadonlySet<string>
): void {
  for (const key of cards.keys()) {
    if (key.startsWith(prefix) && !retained.has(key)) {
      dropMobileQuickQuestion(key)
    }
  }
}
