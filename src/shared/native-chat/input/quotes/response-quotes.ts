import { formatNativeChatQuote } from './native-chat-quote-selection'
import { nativeChatReplyQuoteOf } from './native-chat-reply-quote'
import { boundedRangeInRoot } from './selection-edge-walker'

/** Finds a quoted passage again after its reply redraws. */
export type ResponseQuoteAnchor = {
  start: number
  exact: string
  before: string
  after: string
  repeated: boolean
  ambiguousSource?: string
}

export type ResponseQuote = {
  id: string
  messageId: string
  text: string
  comment: string
  anchor: ResponseQuoteAnchor
}

/** The Markdown a message sends for its quotes, on desktop and phone alike. */
export function formatResponseQuotes(
  items: readonly Pick<ResponseQuote, 'text' | 'comment'>[]
): string {
  return items
    .map(({ text, comment }, index) => {
      const quote = formatNativeChatQuote(items.length > 1 ? `[${index + 1}] ${text}` : text)
      // Number a lone quote too if Edit or Rewind would mistake it for a Reply.
      const quoted = nativeChatReplyQuoteOf(quote)
        ? formatNativeChatQuote(`[1] ${text.trim()}`)
        : quote
      return `${quoted}${comment}`.trimEnd()
    })
    .join('\n\n')
}

const CONTEXT_LENGTH = 24

function uniqueIndex(content: string, text: string): number {
  const first = content.indexOf(text)
  return first !== -1 && !content.includes(text, first + 1) ? first : -1
}

export function responseQuoteAnchor(range: Range, source: Element): ResponseQuoteAnchor | null {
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
  const content = source.textContent ?? ''
  const before = content.slice(Math.max(0, start - CONTEXT_LENGTH), start)
  const after = content.slice(end, end + CONTEXT_LENGTH)
  const repeated = uniqueIndex(content, exact) < 0
  return {
    start,
    exact,
    repeated,
    before,
    after,
    ambiguousSource:
      repeated && uniqueIndex(content, before + exact + after) < 0 ? content : undefined
  }
}

function locate(
  content: string,
  { start, exact, before, after, repeated, ambiguousSource }: ResponseQuoteAnchor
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

export function responseQuoteRange(
  source: Element,
  content: string,
  anchor: ResponseQuoteAnchor
): Range | null {
  const start = locate(content, anchor)
  return start < 0 ? null : responseTextRange(source, start, start + anchor.exact.length)
}

/** The range of `source`'s text content from `start` up to `end`. */
export function responseTextRange(source: Element, start: number, end: number): Range | null {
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
