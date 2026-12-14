// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { annotationForSelection } from './annotation-range'

afterEach(() => {
  document.body.innerHTML = ''
})

function select(html: string, text: string, from = 0) {
  document.body.innerHTML = html
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const start = node.textContent?.indexOf(text, from) ?? -1
    if (start !== -1) {
      const range = document.createRange()
      range.setStart(node, start)
      range.setEnd(node, start + text.length)
      return annotationForSelection({ range, text })
    }
  }
  throw new Error(`${text} is not on the page`)
}

it('names the reply a passage came from, and which of two identical passages it was', () => {
  const reply = '<div data-native-chat-annotation-source="m1"><p>one two one</p></div>'
  expect(select(reply, 'two')).toMatchObject({
    messageId: 'm1',
    text: 'two',
    comment: '',
    anchor: { start: 4, exact: 'two', repeated: false }
  })
  expect(select(reply, 'one', 1)).toMatchObject({ anchor: { start: 8, repeated: true } })
})

it('offers no quote outside an agent reply', () => {
  expect(select('<p>my own words</p>', 'own')).toBeNull()
})
