import { responseTextRange } from '#shared/native-chat/input/quotes/response-quotes'

/** A stretch of a reply's text by position, as a streaming reply keeps replacing its nodes. */
export type SwipeWords = { start: number; end: number }

// Words written with spaces select whole; Chinese and Japanese select by character.
const LETTER = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\p{M}_]/u
const APOSTROPHE = /['’]/
// Punctuation Markdown can take away.
const MARK = /[*_~`[\]()<>$\\#|!]/
const CONTEXT_LENGTH = 24

function insideWord(text: string, at: number): boolean {
  const letter = (index: number) => LETTER.test(text[index] ?? '')
  const apostrophe = (index: number) => APOSTROPHE.test(text[index] ?? '')
  return (
    (letter(at - 1) && letter(at)) ||
    (letter(at - 1) && apostrophe(at) && letter(at + 1)) ||
    (letter(at - 2) && apostrophe(at - 1) && letter(at))
  )
}

function textOffset(root: Element, node: Node, offset: number): number {
  const before = document.createRange()
  before.selectNodeContents(root)
  before.setEnd(node, offset)
  return before.toString().length
}

/** Which character beside the caret is under `x`: a caret on a word's edge doesn't tell the word
 *  from the space next to it. */
function touchedCharacter(
  { startContainer: node, startOffset: at }: Range,
  x: number
): 0 | -1 | null {
  if (!(node instanceof Text)) {
    return null
  }
  const character = document.createRange()
  for (const side of [0, -1] as const) {
    if (at + side >= 0 && at + side < node.length) {
      character.setStart(node, at + side)
      character.setEnd(node, at + side + 1)
      if ([...character.getClientRects()].some(({ left, right }) => x >= left && x < right)) {
        return side
      }
    }
  }
  return null
}

/** The word at a place in the text, or the one its `side` character belongs to, even one drawn in
 *  several spans, as a partly bold one is. Empty between words. */
function wordAround(source: Element, node: Node, offset: number, side: 0 | -1 | null): SwipeWords {
  // Paragraphs and code are drawn as one `div`, with spans inside.
  const block = node instanceof Text ? node.parentElement?.closest('div') : null
  if (!block) {
    const at = textOffset(source, node, offset)
    return { start: at, end: at }
  }
  const text = block.textContent ?? ''
  const at = textOffset(block, node, offset)
  const letter = side !== null && LETTER.test(text[at + side] ?? '') ? at + side : null
  let start = letter ?? at
  let end = letter === null ? at : letter + 1
  while (insideWord(text, start)) {
    start -= 1
  }
  while (insideWord(text, end)) {
    end += 1
  }
  const blockAt = textOffset(source, block, 0)
  return { start: blockAt + start, end: blockAt + end }
}

/** The word at a caret under `x`. */
export const wordsAt = (source: Element, caret: Range, x: number): SwipeWords =>
  wordAround(source, caret.startContainer, caret.startOffset, touchedCharacter(caret, x))

function nearestIndex(text: string, wanted: string, at: number): number {
  const before = text.lastIndexOf(wanted, at)
  const after = text.indexOf(wanted, at)
  return before === -1 || (after !== -1 && after - at < at - before) ? after : before
}

/** `words` followed character by character past Markdown marks that went as they closed. Chinese and
 *  Japanese need this: their stretches are empty, with no word to look for. */
function followPastMarks(words: SwipeWords, was: string, now: string): SwipeWords | null {
  let start: number | null = null
  let at = 0
  for (let index = 0; index < words.end; index += 1) {
    if (index === words.start) {
      start = at
    }
    if (was[index] === now[at]) {
      at += 1
    } else if (!MARK.test(was[index])) {
      return null
    }
  }
  return { start: start ?? at, end: at }
}

/** Where a place in the text `was` is in `now`, by the longest text around it that is still there. A
 *  selection's start goes by what follows it first, and its end by what comes before. */
function followEdge(at: number, edge: 'start' | 'end', was: string, now: string): number {
  for (let length = CONTEXT_LENGTH; length > 0; length -= 1) {
    const after = at + length <= was.length ? nearestIndex(now, was.slice(at, at + length), at) : -1
    const before = at >= length ? nearestIndex(now, was.slice(at - length, at), at - length) : -1
    if (after !== -1 && (edge === 'start' || before === -1)) {
      return after
    }
    if (before !== -1) {
      return before + length
    }
  }
  return Math.min(at, now.length)
}

function findWords(words: SwipeWords, edge: 'start' | 'end', was: string, now: string): SwipeWords {
  // Text only added after them, as a streaming reply mostly does.
  if (now.startsWith(was.slice(0, words.end))) {
    return words
  }
  const past = followPastMarks(words, was, now)
  if (past) {
    return past
  }
  // More than marks went, such as a link's address, or text above changed.
  if (words.start === words.end) {
    const at = followEdge(words.start, edge, was, now)
    return { start: at, end: at }
  }
  const start = followEdge(words.start, 'start', was, now)
  return { start, end: Math.max(start, followEdge(words.end, 'end', was, now)) }
}

/** Where `words`, at the selection's `edge`, of the text `was` are in what `source` says `now`, whole
 *  if more of a word came. */
export function followWords(
  source: Element,
  words: SwipeWords,
  edge: 'start' | 'end',
  was: string,
  now: string
): SwipeWords {
  const found = findWords(words, edge, was, now)
  const range = found.start < found.end ? responseTextRange(source, found.start, found.end) : null
  return range
    ? {
        start: wordAround(source, range.startContainer, range.startOffset, 0).start,
        end: wordAround(source, range.endContainer, range.endOffset, -1).end
      }
    : found
}

/** Selects everything from one stretch to the other, whichever comes first. */
export function selectWords(source: Element, from: SwipeWords, to: SwipeWords): void {
  const start = Math.min(from.start, to.start)
  const end = Math.max(from.end, to.end)
  const range = start < end ? responseTextRange(source, start, end) : null
  const selection = document.getSelection()
  if (range) {
    selection?.setBaseAndExtent(
      range.startContainer,
      range.startOffset,
      range.endContainer,
      range.endOffset
    )
  } else {
    selection?.removeAllRanges()
  }
}
