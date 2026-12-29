import { useSyncExternalStore, type RefObject } from 'react'
import { createNonSecureContextUuid } from '#shared/identifiers/non-secure-context-uuid'
import {
  quotableRangeText,
  readNativeChatQuotableSelection,
  selectedTextEdges
} from '../../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection'
import {
  responseQuoteAnchor,
  type ResponseQuote
} from '#shared/native-chat/input/quotes/response-quotes'
import { serializeVisibleRangeText } from '#shared/markdown/markdown-math-selection'
import { swipeSelecting } from './mobile-native-chat-swipe-selecting'
import { clampRangeTo } from '#shared/native-chat/input/quotes/selection-edge-walker'

/** What Quote keeps, and the plain words Copy takes, without a quote's list markers or code fences. */
export type MobileNativeChatSelectedPassage = { quote: ResponseQuote; plain: string }
export type MobileNativeChatSelectionText = { text: string; plain: string }

// Read only when the selection changes, not per render: the text depends on layout, and the tab's
// own mount can squeeze the transcript to zero height, which blanks it and unmounts the tab again.
let quote: MobileNativeChatSelectionText | null = null
let subscriberCount = 0

function subscribe(onChange: () => void): () => void {
  const update = () => {
    if (swipeSelecting.current) {
      return
    }
    const next = readQuote()
    if (next?.text !== quote?.text || next?.plain !== quote?.plain) {
      quote = next
    }
    onChange()
  }
  subscriberCount += 1
  update()
  document.addEventListener('selectionchange', update)
  return () => {
    document.removeEventListener('selectionchange', update)
    subscriberCount -= 1
    // Unwatched selection changes never reach the cache, so a later mount must not render it.
    if (subscriberCount === 0) {
      quote = null
    }
  }
}

function readQuote(): MobileNativeChatSelectionText | null {
  const selection = readNativeChatQuotableSelection(document.body)
  return selection && { text: selection.text, plain: plainText(selection.range) }
}

// Unlike the selection's own text, a table's row stays on one line.
const plainText = (range: Range) => serializeVisibleRangeText(range, document.body)

/** The agent-reply passage the page's selection holds, as desktop's Add to chat reads it; null otherwise. */
export function useMobileNativeChatSelectionQuote(): MobileNativeChatSelectionText | null {
  return useSyncExternalStore(subscribe, () => quote)
}

/** Whether any of `body`'s text is selected. A dragged handle fires this constantly, so it only
 *  looks; the quote is read when the user takes it. */
export function useMobileNativeChatHasSelectionIn(body: RefObject<unknown>): boolean {
  return useSyncExternalStore(subscribeToSelection, () =>
    Boolean(selectedRangeIn(body.current)?.toString().trim())
  )
}

function subscribeToSelection(onChange: () => void): () => void {
  // As for the bar, a painting finger comes first.
  const update = () => {
    if (!swipeSelecting.current) {
      onChange()
    }
  }
  document.addEventListener('selectionchange', update)
  return () => document.removeEventListener('selectionchange', update)
}

function selectedRangeIn(body: unknown): Range | null {
  const selection = document.getSelection()
  if (!(body instanceof Element) || !selection || selection.rangeCount === 0) {
    return null
  }
  const range = selection.getRangeAt(0)
  // Handles can run past the text; only what is inside it was meant.
  return range.intersectsNode(body) ? clampRangeTo(range, body) : null
}

export function clearMobileNativeChatSelection(): void {
  document.getSelection()?.removeAllRanges()
}

function passage(
  text: string,
  range: Range,
  source: Element,
  messageId: string
): MobileNativeChatSelectedPassage | null {
  const anchor = responseQuoteAnchor(range, source)
  if (!text || !anchor) {
    return null
  }
  return {
    quote: { id: createNonSecureContextUuid(), messageId, text, comment: '', anchor },
    plain: plainText(range)
  }
}

/** The passage selected in `body`, as a quote of `messageId`. */
export function readMobileNativeChatQuoteIn(
  body: unknown,
  messageId: string
): MobileNativeChatSelectedPassage | null {
  const range = selectedRangeIn(body)
  return range && body instanceof Element
    ? passage(quotableRangeText(range, body), range, body, messageId)
    : null
}

/** The passage selected in a transcript reply, as a quote of it. */
export function readMobileNativeChatTranscriptQuote(): MobileNativeChatSelectedPassage | null {
  const selected = readNativeChatQuotableSelection(document.body)
  const source = selected
    ? selectedTextEdges(selected.range)?.first.parentElement?.closest<HTMLElement>(
        '[data-native-chat-annotation-source]'
      )
    : null
  const messageId = source?.dataset.nativeChatAnnotationSource
  return selected && source && messageId
    ? passage(selected.text, selected.range, source, messageId)
    : null
}
