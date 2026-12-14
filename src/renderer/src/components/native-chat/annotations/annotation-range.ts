import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { boundedRangeInRoot } from '../../../../../shared/native-chat/input/quotes/selection-edge-walker'
import { selectedTextEdges } from '../../../../../shared/native-chat/input/quotes/native-chat-quote-selection'
import type { ResponseAnnotation } from './native-chat-annotations'
import type { QuotableSelection } from '../selection-quotes/SelectionAddToChatPopover'

const CONTEXT_LENGTH = 24

function uniqueIndex(content: string, text: string): number {
  const first = content.indexOf(text)
  return first !== -1 && !content.includes(text, first + 1) ? first : -1
}

export function annotationForSelection({
  range,
  text
}: QuotableSelection): ResponseAnnotation | null {
  // Shadow trees have no text offsets in the reply. They can still use Add to chat.
  if (range.startContainer.getRootNode() instanceof ShadowRoot) {
    return null
  }
  const anchor = selectedTextEdges(range)?.first.parentElement
  const source = anchor?.closest<HTMLElement>('[data-native-chat-annotation-source]')
  const messageId = source?.dataset.nativeChatAnnotationSource
  if (!source || !messageId) {
    return null
  }
  const bounded = source.contains(range.commonAncestorContainer)
    ? range
    : boundedRangeInRoot(range, source)
  // The outgoing quote can contain line breaks and TeX that aren't in the DOM.
  const raw = bounded?.toString() ?? ''
  const exact = raw.trim()
  if (!bounded || !exact) {
    return null
  }
  const prefix = document.createRange()
  prefix.selectNodeContents(source)
  prefix.setEnd(bounded.startContainer, bounded.startOffset)
  const start = prefix.toString().length + raw.length - raw.trimStart().length
  const end = start + exact.length
  const content = source.textContent
  const before = content.slice(Math.max(0, start - CONTEXT_LENGTH), start)
  const after = content.slice(end, end + CONTEXT_LENGTH)
  const repeated = uniqueIndex(content, exact) < 0
  return {
    id: createNonSecureContextUuid(),
    messageId,
    text,
    comment: '',
    anchor: {
      start,
      exact,
      repeated,
      before,
      after,
      ambiguousSource:
        repeated && uniqueIndex(content, before + exact + after) < 0 ? content : undefined
    }
  }
}

function locate(
  content: string,
  { start, exact, before, after, repeated, ambiguousSource }: ResponseAnnotation['anchor']
): number {
  // Identical passages can trade places even at the same offset. Only trust an unchanged prefix while streaming.
  if (ambiguousSource !== undefined) {
    return content.startsWith(ambiguousSource) ? start : -1
  }
  const context = before + exact + after
  if (content.startsWith(context, start - before.length)) {
    return start
  }
  // A repeated phrase left behind after an edit may belong to another paragraph.
  const match = uniqueIndex(content, context)
  if (match >= 0 && (before || after)) {
    return match + before.length
  }
  return repeated ? -1 : uniqueIndex(content, exact)
}

export function annotationRange(
  source: HTMLElement,
  content: string,
  anchor: ResponseAnnotation['anchor']
): Range | null {
  const start = locate(content, anchor)
  if (start < 0) {
    return null
  }
  const end = start + anchor.exact.length
  const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const next = offset + (node.textContent?.length ?? 0)
    if (offset <= start && start < next) {
      range.setStart(node, start - offset)
    }
    if (end <= next) {
      range.setEnd(node, end - offset)
      return range
    }
    offset = next
  }
  return null
}
