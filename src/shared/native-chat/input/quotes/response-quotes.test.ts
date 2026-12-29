// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { formatResponseQuotes, responseQuoteAnchor, responseQuoteRange } from './response-quotes'

afterEach(() => {
  document.body.innerHTML = ''
})

/** Quotes `text` from `before`, then says what is highlighted once the reply reads `after`. */
function follow(before: string, text: string, after: string, from = 0): string | null {
  const reply = document.createElement('div')
  document.body.append(reply)
  reply.innerHTML = before
  const node = [...reply.querySelectorAll('p')]
    .map((p) => p.firstChild)
    .find((child): child is Text => child instanceof Text && child.data.includes(text, from))
  if (!node) {
    throw new Error(`${text} is not in the reply`)
  }
  const range = document.createRange()
  const start = node.data.indexOf(text, from)
  range.setStart(node, start)
  range.setEnd(node, start + text.length)
  const anchor = responseQuoteAnchor(range, reply)
  if (!anchor) {
    throw new Error('Expected an anchor')
  }
  reply.innerHTML = after
  const found = responseQuoteRange(reply, reply.textContent ?? '', anchor)
  if (!found) {
    return null
  }
  const lead = document.createRange()
  lead.setStart(reply, 0)
  lead.setEnd(found.startContainer, found.startOffset)
  return `${lead.toString().length}:${found.toString()}`
}

describe('formatResponseQuotes', () => {
  it('numbers several quotes and keeps each comment with its own', () => {
    expect(
      formatResponseQuotes([
        { text: 'a\nb', comment: 'why?' },
        { text: 'c', comment: '' }
      ])
    ).toBe('> [1] a\n> b\n\nwhy?\n\n> [2] c')
    expect(formatResponseQuotes([{ text: 'only', comment: 'ok' }])).toBe('> only\n\nok')
  })

  it('numbers a lone quote that Edit would otherwise take for a Reply', () => {
    const text = 'Replying to my earlier message:\nhello'
    expect(formatResponseQuotes([{ text, comment: '' }])).toBe(
      '> [1] Replying to my earlier message:\n> hello'
    )
  })
})

describe('finding a quoted passage again', () => {
  it('follows it past text added around it and into new formatting', () => {
    expect(follow('<p>the pod died</p>', 'pod', '<p>the pod died twice</p>')).toBe('4:pod')
    expect(follow('<p>the pod died</p>', 'pod', '<p>Then the pod died</p>')).toBe('9:pod')
    expect(follow('<p>the pod died</p>', 'pod', '<p>the <b>po</b>d died</p>')).toBe('4:pod')
  })

  it('gives up instead of marking the wrong one of two identical passages', () => {
    expect(follow('<p>one two one</p>', 'one', '<p>one two one</p>', 1)).toBe('8:one')
    expect(follow('<p>one two one</p>', 'one', '<p>three one</p>', 1)).toBeNull()
    expect(follow('<p>the pod died</p>', 'pod', '<p>all gone</p>')).toBeNull()
  })

  it('trusts a place among many identical ones only while everything before it stands', () => {
    const lines = 'ab '.repeat(30)
    expect(follow(`<p>${lines}</p>`, 'ab', `<p>${lines}more</p>`, 45)).toBe('45:ab')
    expect(follow(`<p>${lines}</p>`, 'ab', `<p>xy ${lines.slice(3)}</p>`, 45)).toBeNull()
  })
})
