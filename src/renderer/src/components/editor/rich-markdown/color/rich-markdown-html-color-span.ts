import { Color, TextStyle } from '@tiptap/extension-text-style'

// Why: the color lands in a DOM style attribute, so only plain color literals are accepted.
const COLOR_VALUE =
  '(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20}|(?:rgb|hsl)a?\\(\\s*[0-9.%]+(?:\\s*[, /]\\s*[0-9.%]+){2,3}\\s*\\))'
const OPEN_BODY = `<span\\s+style\\s*=\\s*(?:"\\s*color\\s*:\\s*${COLOR_VALUE}\\s*;?\\s*"|'\\s*color\\s*:\\s*${COLOR_VALUE}\\s*;?\\s*')\\s*>`
const OPEN_TAG = new RegExp(`^${OPEN_BODY}`)
const COLOR_ONLY = new RegExp(`^${COLOR_VALUE}$`)
const NEXT_SPAN_TAG = /<(\/?)span(?=[\s>/])/gi
const CLOSE_TAG = '</span>'
// Tags, images, doc links, footnotes, entities and formulas can't carry a color mark.
const UNCOLORABLE = /[<`\r&]|!\[|\[\[|\[\^|\$\S(?:[^$]*\S)?\$(?!\d)/

export type HtmlColorSpanMatch = {
  color: string
  /** The tag as written, saved back unchanged while its color is. */
  openTag: string
  /** Exclusive end of the open tag. */
  openEnd: number
  closeStart: number
  /** Exclusive end of the close tag. */
  closeEnd: number
}

export function isSafeHtmlColor(value: string): boolean {
  return COLOR_ONLY.test(value)
}

/**
 * Match a single-line `<span style="color:…">text</span>` starting at `index`.
 * Anything else (nested tags, line breaks, content no color mark fits) stays raw inline HTML, so a
 * span is only ever parsed when the editor can save it exactly as it was.
 */
export function matchHtmlColorSpan(source: string, index: number): HtmlColorSpanMatch | null {
  const open = OPEN_TAG.exec(source.slice(index, index + 200))
  if (!open) {
    return null
  }
  const color = open[1] ?? open[2]
  const openEnd = index + open[0].length
  const lineEnd = source.indexOf('\n', openEnd)
  const limit = lineEnd === -1 ? source.length : lineEnd
  NEXT_SPAN_TAG.lastIndex = openEnd
  const next = NEXT_SPAN_TAG.exec(source)
  if (!next || next[1] !== '/' || next.index >= limit) {
    return null
  }
  if (!source.startsWith(CLOSE_TAG, next.index)) {
    return null
  }
  const content = source.slice(openEnd, next.index)
  const closeEnd = next.index + CLOSE_TAG.length
  // The editor would join two touching spans of one color into one.
  if (content.trim() === '' || UNCOLORABLE.test(content) || source.startsWith(open[0], closeEnd)) {
    return null
  }
  return { color, openTag: open[0], openEnd, closeStart: next.index, closeEnd }
}

/**
 * Stateful scanner for the source encoder: returns the source text (an open or close tag of a
 * colored span) to copy verbatim, or null when `index` starts something else.
 */
export function createHtmlColorSpanPassthrough(): (source: string, index: number) => string | null {
  const closeEnds = new Map<number, number>()
  return (source, index) => {
    const closeEnd = closeEnds.get(index)
    if (closeEnd !== undefined) {
      return source.slice(index, closeEnd)
    }
    let backslashes = 0
    while (source[index - 1 - backslashes] === '\\') {
      backslashes += 1
    }
    const span =
      source[index] === '<' && backslashes % 2 === 0 ? matchHtmlColorSpan(source, index) : null
    if (!span) {
      return null
    }
    closeEnds.set(span.closeStart, span.closeEnd)
    return source.slice(index, span.openEnd)
  }
}

const passthroughByScan = new WeakMap<object, (source: string, index: number) => string | null>()

/** Stateful tag check keyed to a scan instance so callers avoid carrying extra state fields. */
export function isHtmlColorSpanTag(scan: object, source: string, index: number): boolean {
  let passthrough = passthroughByScan.get(scan)
  if (!passthrough) {
    passthrough = createHtmlColorSpanPassthrough()
    passthroughByScan.set(scan, passthrough)
  }
  return passthrough(source, index) !== null
}

/** True when `index` starts an unescaped `<` that is not a colored span tag. */
export function isRawHtmlTagStart(scan: object, source: string, index: number): boolean {
  if (source[index] !== '<') {
    return false
  }
  let backslashes = 0
  while (source[index - 1 - backslashes] === '\\') {
    backslashes += 1
  }
  return backslashes % 2 === 0 && !isHtmlColorSpanTag(scan, source, index)
}

/**
 * Text color via Tiptap's TextStyle mark and Color attribute. Markdown spelling is
 * `<span style="color:#dc2626">text</span>`; the encoder in raw-markdown-html.ts leaves matched
 * single-line spans as source so this tokenizer sees them, and every other span stays raw HTML.
 */
export const RichMarkdownTextStyle = TextStyle.extend({
  addAttributes() {
    return { ...this.parent?.(), openTag: { default: null, rendered: false } }
  },
  markdownTokenName: 'htmlColorSpan',
  markdownTokenizer: {
    name: 'htmlColorSpan',
    level: 'inline',
    start: (src: string) => src.indexOf('<span'),
    tokenize(src, _tokens, lexer) {
      const match = matchHtmlColorSpan(src, 0)
      if (!match) {
        return undefined
      }
      const content = src.slice(match.openEnd, match.closeStart)
      return {
        type: 'htmlColorSpan',
        raw: src.slice(0, match.closeEnd),
        text: content,
        color: match.color,
        openTag: match.openTag,
        tokens: lexer.inlineTokens(content)
      }
    }
  },
  parseMarkdown: (token, helpers) =>
    helpers.applyMark('textStyle', helpers.parseInline(token.tokens ?? []), {
      color: 'color' in token && typeof token.color === 'string' ? token.color : null,
      openTag: 'openTag' in token && typeof token.openTag === 'string' ? token.openTag : null
    }),
  renderMarkdown: (node, helpers) => {
    const color = node.attrs?.color
    const content = helpers.renderChildren(node)
    if (typeof color !== 'string' || !isSafeHtmlColor(color)) {
      return content
    }
    const written: unknown = node.attrs?.openTag
    const tag = typeof written === 'string' ? OPEN_TAG.exec(written) : null
    const keepsTag = tag !== null && (tag[1] ?? tag[2]) === color
    return `${keepsTag ? tag[0] : `<span style="color:${color}">`}${content}</span>`
  }
})

export const richMarkdownTextColorExtensions = [RichMarkdownTextStyle, Color]
