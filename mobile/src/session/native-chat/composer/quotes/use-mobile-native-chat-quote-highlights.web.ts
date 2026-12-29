import { useLayoutEffect, type RefObject } from 'react'
import {
  responseQuoteRange,
  type ResponseQuote
} from '#shared/native-chat/input/quotes/response-quotes'
import { rangeTextRects } from './range-text-rects'

// Styled by the page's `::highlight(orca-chat-quote)` rule (mobile-web-app-page-styles.mjs).
const HIGHLIGHT_NAME = 'orca-chat-quote'
// A longer press opens the message's menu.
const TAP_MS = 400
const TAP_SLOP = 10
// A quote wins over a link in it, but not over a button, such as a code block's Copy.
const CONTROL_SELECTOR = 'button, [role="button"], input, summary'
// Reaches over the gap between a passage's lines.
const LINE_GAP = 4
// Highlights are page-wide, so every marked reply paints together.
const rangesBySource = new Map<Element, readonly Range[]>()

// iOS before 17.2 has no CSS highlights; the quotes still send.
const canPaint = () => typeof Highlight === 'function' && 'highlights' in CSS

function paint(): void {
  if (!canPaint()) {
    return
  }
  const ranges = [...rangesBySource.values()].flat()
  if (ranges.length > 0) {
    CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(...ranges))
  } else {
    CSS.highlights.delete(HIGHLIGHT_NAME)
  }
}

const covers = (range: Range, x: number, y: number) =>
  rangeTextRects(range).some(
    (rect) =>
      x >= rect.left && x <= rect.right && y >= rect.top - LINE_GAP && y <= rect.bottom + LINE_GAP
  )

/** Marks the quoted passages in a drawn reply, following it as it redraws; a tap on one opens it. */
export function useMobileNativeChatQuoteHighlights(
  source: RefObject<unknown>,
  items: readonly ResponseQuote[],
  onTap: (item: ResponseQuote) => void
): void {
  useLayoutEffect(() => {
    const node = source.current
    if (!(node instanceof HTMLElement) || items.length === 0) {
      return
    }
    const mark = () => {
      const content = node.textContent ?? ''
      rangesBySource.set(
        node,
        items.flatMap(({ anchor }) => responseQuoteRange(node, content, anchor) ?? [])
      )
      paint()
    }
    mark()
    // A streaming reply changes many times a frame.
    let frame = 0
    const changes = new MutationObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(mark)
    })
    changes.observe(node, { childList: true, subtree: true, characterData: true })
    let press = { x: 0, y: 0, at: 0 }
    const onDown = (event: PointerEvent) => {
      press = { x: event.clientX, y: event.clientY, at: event.timeStamp }
    }
    // Captured, so a link inside the passage doesn't open too.
    const onClick = (event: MouseEvent) => {
      const { clientX: x, clientY: y } = event
      const control =
        event.target instanceof Element ? event.target.closest(CONTROL_SELECTOR) : null
      if (
        (control && node.contains(control)) ||
        event.timeStamp - press.at > TAP_MS ||
        Math.hypot(x - press.x, y - press.y) > TAP_SLOP ||
        document.getSelection()?.isCollapsed === false
      ) {
        return
      }
      const content = node.textContent ?? ''
      const item = items.findLast(({ anchor }) => {
        const range = responseQuoteRange(node, content, anchor)
        return range !== null && covers(range, x, y)
      })
      if (item) {
        event.stopPropagation()
        event.preventDefault()
        onTap(item)
      }
    }
    if (canPaint()) {
      node.addEventListener('pointerdown', onDown, { passive: true })
      node.addEventListener('click', onClick, { capture: true })
    }
    return () => {
      node.removeEventListener('pointerdown', onDown)
      node.removeEventListener('click', onClick, { capture: true })
      changes.disconnect()
      cancelAnimationFrame(frame)
      rangesBySource.delete(node)
      paint()
    }
  }, [source, items, onTap])
}
