import { createNonSecureContextUuid } from '#shared/identifiers/non-secure-context-uuid'
import { selectedTextEdges } from '#shared/native-chat/input/quotes/native-chat-quote-selection'
import {
  responseQuoteAnchor,
  type ResponseQuote
} from '#shared/native-chat/input/quotes/response-quotes'
import type { QuotableSelection } from '../selection-quotes/SelectionAddToChatPopover'

export function annotationForSelection({ range, text }: QuotableSelection): ResponseQuote | null {
  // Shadow trees have no text offsets in the reply. They can still use Add to chat.
  if (range.startContainer.getRootNode() instanceof ShadowRoot) {
    return null
  }
  const first = selectedTextEdges(range)?.first.parentElement
  const source = first?.closest<HTMLElement>('[data-native-chat-annotation-source]')
  const messageId = source?.dataset.nativeChatAnnotationSource
  const anchor = source && responseQuoteAnchor(range, source)
  return messageId && anchor
    ? { id: createNonSecureContextUuid(), messageId, text, comment: '', anchor }
    : null
}
