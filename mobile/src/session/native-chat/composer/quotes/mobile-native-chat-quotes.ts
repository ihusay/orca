import { createContext, useContext, useMemo, useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'
import {
  formatResponseQuotes,
  type ResponseQuote
} from '#shared/native-chat/input/quotes/response-quotes'
import { stripHiddenPromptCharacters } from '#shared/text/prompt-hidden-characters'

const NONE: readonly ResponseQuote[] = []
// Module scope, so quotes outlive a switch to another tab; like desktop's, they are never saved.
const quotesByChat = new Map<string, readonly ResponseQuote[]>()
const listeners = createListenerSet()

function write(key: string, items: readonly ResponseQuote[]): void {
  if (items.length > 0) {
    quotesByChat.set(key, items)
  } else {
    quotesByChat.delete(key)
  }
  listeners.notify()
}

/** The chat tab whose next message carries the quotes, as it keeps the draft across /clear; null where there is no composer to send them. */
export const MobileNativeChatQuotesContext = createContext<string | null>(null)

export type MobileNativeChatQuotes = {
  key: string
  items: readonly ResponseQuote[]
  /** Adds the quote, or replaces the one it edits. */
  save: (item: ResponseQuote) => void
  remove: (id: string) => void
  /** Empties the list into `body`, which is then an ordinary draft a refused send can return. */
  expandInto: (body: string) => string
}

export function useMobileNativeChatQuotes(): MobileNativeChatQuotes | null {
  const key = useContext(MobileNativeChatQuotesContext)
  const read = () => (key === null ? NONE : (quotesByChat.get(key) ?? NONE))
  const items = useSyncExternalStore(listeners.subscribe, read, read)
  return useMemo(() => {
    if (key === null) {
      return null
    }
    const current = () => quotesByChat.get(key) ?? NONE
    return {
      key,
      items,
      save: (item) => {
        const clean = {
          ...item,
          text: stripHiddenPromptCharacters(item.text).text.trim(),
          comment: stripHiddenPromptCharacters(item.comment).text.trim()
        }
        if (clean.text) {
          const held = current()
          write(
            key,
            held.some(({ id }) => id === item.id)
              ? held.map((old) => (old.id === item.id ? clean : old))
              : [...held, clean]
          )
        }
      },
      remove: (id) =>
        write(
          key,
          current().filter((item) => item.id !== id)
        ),
      expandInto: (body) => {
        const quoted = formatResponseQuotes(current())
        write(key, NONE)
        return [quoted, body].filter((part) => part.trim()).join('\n\n')
      }
    }
  }, [items, key])
}

// One array per message for as long as the chat's quotes stand, so rows without any never redraw.
const byMessage = new WeakMap<readonly ResponseQuote[], Map<string, readonly ResponseQuote[]>>()

function quotesOf(items: readonly ResponseQuote[], messageId: string): readonly ResponseQuote[] {
  if (!items.some((item) => item.messageId === messageId)) {
    return NONE
  }
  const lists = byMessage.get(items) ?? new Map<string, readonly ResponseQuote[]>()
  byMessage.set(items, lists)
  const own = lists.get(messageId) ?? items.filter((item) => item.messageId === messageId)
  lists.set(messageId, own)
  return own
}

/** The waiting quotes taken from one message. */
export function useMobileNativeChatMessageQuotes(messageId: string): readonly ResponseQuote[] {
  const key = useContext(MobileNativeChatQuotesContext)
  const read = () => (key === null ? NONE : quotesOf(quotesByChat.get(key) ?? NONE, messageId))
  return useSyncExternalStore(listeners.subscribe, read, read)
}
