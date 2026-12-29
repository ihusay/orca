import {
  mobileNativeChatQuotePlace,
  type MobileNativeChatQuotePlaceInput
} from './mobile-native-chat-quote-carry'
import { useMobileNativeChatBoxQuestion } from '../drafts/mobile-native-chat-draft-store'
import type { useMobileNativeChatQuotes } from './mobile-native-chat-quotes'

/**
 * The draft with the waiting quotes in it. A command, a goal (`quotes` is null) or an answer to a
 * bot's question is no message, so the quotes wait for the next one.
 */
export function useMobileNativeChatQuotedDraft({
  quotes,
  place,
  onChangeText
}: {
  quotes: ReturnType<typeof useMobileNativeChatQuotes> | null
  place: MobileNativeChatQuotePlaceInput
  onChangeText: (text: string) => void
}): { count: number; take: () => string } {
  const answering = useMobileNativeChatBoxQuestion(place.draftKey) !== null
  const target =
    quotes && quotes.items.length > 0 && !answering ? mobileNativeChatQuotePlace(place) : null
  if (!quotes || !target) {
    return { count: 0, take: () => place.value }
  }
  return {
    count: quotes.items.length,
    take: () => {
      const text = target.lead + quotes.expandInto(target.body)
      // The draft becomes the quoted text first, so the send clears it and a refusal returns it.
      onChangeText(text)
      return text
    }
  }
}
