// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { followWords, selectWords, wordsAt } from './swipe-words'

afterEach(() => {
  vi.restoreAllMocks()
  document.getSelection()?.removeAllRanges()
  document.body.innerHTML = ''
})

function reply(html: string): HTMLElement {
  const source = document.createElement('section')
  source.innerHTML = html
  document.body.append(source)
  return source
}

/** The words chosen by a finger at `x` with the caret at `at` in the reply's first text; every
 *  character is 10 wide. */
function touch(source: HTMLElement, at: number, x = at * 10 + 5): [number, number, string] {
  vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function (this: Range) {
    const { startOffset } = this
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers only spread the list.
    return [new DOMRect(startOffset * 10, 0, 10, 10)] as unknown as DOMRectList
  })
  const node = document.createTreeWalker(source, NodeFilter.SHOW_TEXT).nextNode()
  if (!node) {
    throw new Error('Expected text')
  }
  const caret = document.createRange()
  caret.setStart(node, at)
  const { start, end } = wordsAt(source, caret, x)
  return [start, end, (source.textContent ?? '').slice(start, end)]
}

describe('the word under a finger', () => {
  it('takes a whole word, drawn in one span or several, with its apostrophe', () => {
    expect(touch(reply('<div>restart the pod</div>'), 3)).toEqual([0, 7, 'restart'])
    expect(touch(reply('<div>re<b>start</b> now</div>'), 0)).toEqual([0, 7, 'restart'])
    expect(touch(reply("<div>don't stop</div>"), 1)).toEqual([0, 5, "don't"])
  })

  it('tells a word from the space after it when the caret sits between them', () => {
    expect(touch(reply('<div>a pod</div>'), 1, 5)).toEqual([0, 1, 'a'])
    expect(touch(reply('<div>- pod</div>'), 2, 25)).toEqual([2, 5, 'pod'])
    expect(touch(reply('<div>( ) pod</div>'), 2)).toEqual([2, 2, ''])
  })

  it('starts Chinese at the character touched', () => {
    expect(touch(reply('<div>调高内存</div>'), 2)).toEqual([2, 2, ''])
  })
})

describe('following a swipe while the reply streams', () => {
  const followed = (was: string, word: string, html: string): string => {
    const start = was.indexOf(word)
    const source = reply(html)
    const now = source.textContent ?? ''
    const { start: from, end } = followWords(
      source,
      { start, end: start + word.length },
      'start',
      was,
      now
    )
    return now.slice(from, end)
  }

  it('keeps its words as text arrives, marks close and a word grows', () => {
    expect(followed('see pod', 'see', '<div>see pod logs</div>')).toBe('see')
    expect(followed('see **pod** lo', 'pod', '<div>see <b>pod</b> logs</div>')).toBe('pod')
    expect(followed('see pod lo', 'lo', '<div>see pod logs</div>')).toBe('logs')
    expect(followed('see [pod](http://x) now', 'now', '<div>see <a>pod</a> now</div>')).toBe('now')
  })

  it('keeps both ends of a Chinese swipe in place as marks close between them', () => {
    const was = '调**高**内存'
    const source = reply('<div>调<b>高</b>内存</div>')
    const at = (offset: number, edge: 'start' | 'end') =>
      followWords(source, { start: offset, end: offset }, edge, was, '调高内存')
    expect(at(1, 'start')).toEqual({ start: 1, end: 1 })
    expect(at(7, 'end')).toEqual({ start: 3, end: 3 })
    // Repeated characters look alike, so only counting past the marks finds the right one.
    const laugh = reply('<div>哈<b>哈</b>哈哈</div>')
    const second = { start: 3, end: 3 }
    expect(followWords(laugh, second, 'start', '哈**哈**哈哈', '哈哈哈哈')).toEqual({
      start: 1,
      end: 1
    })
  })

  it('selects everything between two words, whichever came first', () => {
    const source = reply('<div>one two three</div>')
    selectWords(source, { start: 8, end: 13 }, { start: 4, end: 7 })
    expect(document.getSelection()?.toString()).toBe('two three')
  })
})
