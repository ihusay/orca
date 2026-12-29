import type { RefObject } from 'react'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'

// Native screens draw no DOM ranges to mark.
export function useMobileNativeChatQuoteHighlights(
  _source: RefObject<unknown>,
  _items: readonly ResponseQuote[],
  _onTap: (item: ResponseQuote) => void
): void {}
