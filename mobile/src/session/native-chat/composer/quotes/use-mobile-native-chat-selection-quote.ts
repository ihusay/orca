import type { RefObject } from 'react'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'

/** What Quote keeps, and the plain words Copy takes, without a quote's list markers or code fences. */
export type MobileNativeChatSelectedPassage = { quote: ResponseQuote; plain: string }

export type MobileNativeChatSelectionQuote = {
  text: string
  plain: string
  /** The reply it is from, whose actions sheet the selection bar opens. */
  replyId: string | null
}

// Native screens draw no DOM selection; only the page offers a quote.
export function useMobileNativeChatSelectionQuote(): MobileNativeChatSelectionQuote | null {
  return null
}

export function useMobileNativeChatHasSelectionIn(_body: RefObject<unknown>): boolean {
  return false
}

export function clearMobileNativeChatSelection(): void {}

export function readMobileNativeChatQuoteIn(
  _body: unknown,
  _messageId: string
): MobileNativeChatSelectedPassage | null {
  return null
}

export function readMobileNativeChatTranscriptQuote(): MobileNativeChatSelectedPassage | null {
  return null
}
