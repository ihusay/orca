import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, expect, it } from 'vitest'
import {
  MobileNativeChatQuotesContext,
  useMobileNativeChatMessageQuotes,
  useMobileNativeChatQuotes
} from './mobile-native-chat-quotes'

let renderer: ReactTestRenderer | undefined
let quotes: ReturnType<typeof useMobileNativeChatQuotes>
let ofReply: ReturnType<typeof useMobileNativeChatMessageQuotes>

function Chat() {
  quotes = useMobileNativeChatQuotes()
  ofReply = useMobileNativeChatMessageQuotes('reply-1')
  return null
}

function show(chat: string | null): void {
  act(() => {
    renderer?.unmount()
    renderer = create(
      createElement(MobileNativeChatQuotesContext, { value: chat }, createElement(Chat))
    )
  })
}

const quote = (id: string, text: string, comment = '', messageId = 'reply-1') => ({
  id,
  messageId,
  text,
  comment,
  anchor: { start: 0, exact: text, before: '', after: '', repeated: false }
})

afterEach(() => {
  for (const chat of ['a', 'b']) {
    show(chat)
    act(() => void quotes?.expandInto(''))
  }
  act(() => renderer?.unmount())
  renderer = undefined
})

it('keeps each chat’s quotes across a tab switch, and sends them once', () => {
  show('a')
  act(() => quotes?.save(quote('1', 'first', 'old')))
  act(() => quotes?.save(quote('2', 'second', '', 'reply-2')))
  act(() => quotes?.save(quote('1', 'first', ' why? ')))
  expect(ofReply.map(({ id }) => id)).toEqual(['1'])

  show('b')
  expect(quotes?.items).toEqual([])
  show('a')
  let message = ''
  act(() => {
    message = quotes?.expandInto('please explain') ?? ''
  })
  expect(message).toBe('> [1] first\n\nwhy?\n\n> [2] second\n\nplease explain')
  expect(quotes?.items).toEqual([])
  expect(quotes?.expandInto('next')).toBe('next')
})

it('removes one quote and ignores an empty one', () => {
  show('a')
  act(() => quotes?.save(quote('1', 'first')))
  act(() => quotes?.save(quote('2', '  ')))
  act(() => quotes?.save(quote('3', 'third')))
  act(() => quotes?.remove('1'))
  expect(quotes?.items.map(({ id }) => id)).toEqual(['3'])
})

it('offers no quotes where nothing can send them', () => {
  show(null)
  expect(quotes).toBeNull()
  expect(ofReply).toEqual([])
})
