import { useEffect, type RefObject } from 'react'
import { caretRangeAtPoint } from '../../../../components/rich-markdown/editing/editor-selection'
import { hasHorizontalScrollableAncestor } from '../../../tabs/horizontal-scroll-ancestor'
import { clearMobileNativeChatSelection } from './use-mobile-native-chat-selection-quote'
import { KEEPS_SELECTION_SELECTOR } from './keep-selection-props'
import { rangeTextRects, UNSELECTABLE_SELECTOR } from './range-text-rects'
import { followWords, selectWords, wordsAt, type SwipeWords } from './swipe-words'
import { swipeSelecting } from './mobile-native-chat-swipe-selecting'

// The same feel as the swipe that opens the sidebar (sidebar-swipe-handoff.ts).
const SLOP = 10
const DOMINANCE = 1.5
// Holding still this long first is a long press, which the browser or the message menu owns.
const LONG_PRESS_MS = 400
// A touch this near a selection's ends is after its handles.
const HANDLE_REACH = 28
// Text chosen by a swipe is selectable while it stays chosen (mobile-web-app-page-styles.mjs).
const SELECTABLE_ATTRIBUTE = 'data-orca-swipe-select'

const selected = (): Selection | null => {
  const selection = document.getSelection()
  return selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection : null
}

function nearHandles(x: number, y: number): boolean {
  const range = selected()?.getRangeAt(0)
  const rects = range ? rangeTextRects(range) : []
  const first = rects[0]
  const last = rects.at(-1)
  const near = (atX: number, top: number, bottom: number) =>
    Math.abs(x - atX) < HANDLE_REACH && y > top - HANDLE_REACH && y < bottom + HANDLE_REACH
  return Boolean(
    first &&
    last &&
    (near(first.left, first.top, first.bottom) || near(last.right, last.top, last.bottom))
  )
}

function wordsIn(source: Element, x: number, y: number): SwipeWords | null {
  const caret = caretRangeAtPoint({ getDocument: () => document }, x, y)
  const node = caret?.startContainer
  const parent = node instanceof Element ? node : node?.parentElement
  return caret && source.contains(caret.startContainer) && !parent?.closest(UNSELECTABLE_SELECTOR)
    ? wordsAt(source, caret, x)
    : null
}

/** Paints a selection with one finger: a sideways swipe over `source` starts it, then it follows the
 *  finger any way. Vertical swipes still scroll. In the chat only a `rightward` one starts it, as a
 *  leftward one opens the sidebar. */
export function useMobileNativeChatSwipeSelect(
  source: RefObject<unknown>,
  swipe: 'sideways' | 'rightward' | null
): void {
  // oxlint-disable-next-line react-doctor/effect-needs-cleanup -- Cleanup runs finish() and letGo(), which remove every listener.
  useEffect(() => {
    const node = source.current
    if (!(node instanceof HTMLElement) || swipe === null) {
      return
    }
    let start: { x: number; y: number; at: number; target: HTMLElement } | null = null
    // The words the swipe began on and last reached, in the reply's text as it was then.
    let painted: { from: SwipeWords; to: SwipeWords; text: string } | null = null
    let press: { x: number; y: number; at: number } | null = null
    // The last move handled: one that reaches both the target and the reply counts once.
    let handled: TouchEvent | null = null
    const onStart = (event: TouchEvent) => {
      finish()
      const touch = event.touches[0]
      if (
        event.touches.length !== 1 ||
        !touch ||
        !(event.target instanceof HTMLElement) ||
        nearHandles(touch.clientX, touch.clientY)
      ) {
        return
      }
      const { target } = event
      start = { x: touch.clientX, y: touch.clientY, at: event.timeStamp, target }
      // A streaming reply can replace the touched word, and then its events no longer reach the reply.
      if (target !== node) {
        target.addEventListener('touchmove', onMove, { passive: false })
      }
      target.addEventListener('touchend', onEnd)
      target.addEventListener('touchcancel', onCancel)
    }
    const begins = (dx: number, dy: number, at: number): boolean | null => {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) {
        return null
      }
      return (
        start !== null &&
        at - start.at < LONG_PRESS_MS &&
        Math.abs(dx) >= Math.abs(dy) * DOMINANCE &&
        (swipe === 'sideways' || dx > 0) &&
        !hasHorizontalScrollableAncestor(start.target, node)
      )
    }
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (!start || !touch || event === handled) {
        return
      }
      handled = event
      // Once painting, a move the page can't hold still paints.
      if (event.touches.length !== 1 || (!painted && !event.cancelable)) {
        onCancel()
        return
      }
      const { clientX: x, clientY: y } = touch
      if (!painted) {
        const began = begins(x - start.x, y - start.y, event.timeStamp)
        if (began === null) {
          return
        }
        if (began) {
          node.setAttribute(SELECTABLE_ATTRIBUTE, '')
          const from = wordsIn(node, start.x, start.y)
          painted = from && { from, to: from, text: node.textContent ?? '' }
        }
        if (!painted) {
          finish()
          release()
          return
        }
        swipeSelecting.current = true
        // This press is no tap, wherever it ends.
        press = null
        // A second finger anywhere is a pinch, not a choice.
        document.addEventListener('touchstart', onCancel, { capture: true, passive: true })
        document.addEventListener('selectionchange', release)
        document.addEventListener('pointerdown', onPress, { capture: true })
        document.addEventListener('pointerup', onLift, { capture: true })
      }
      if (event.cancelable) {
        event.preventDefault()
      }
      follow()
      const to = wordsIn(node, x, y)
      if (to) {
        painted.to = to
        selectWords(node, painted.from, to)
      }
    }
    // A streaming reply may have redrawn, which moves or empties the browser's own selection.
    const follow = () => {
      const text = node.textContent ?? ''
      if (painted && painted.text !== text) {
        const { from, to, text: was } = painted
        const backward = to.start < from.start
        painted = {
          from: followWords(node, from, backward ? 'end' : 'start', was, text),
          to: followWords(node, to, backward ? 'start' : 'end', was, text),
          text
        }
      }
    }
    const onEnd = () => {
      follow()
      if (painted) {
        selectWords(node, painted.from, painted.to)
      }
      finish()
    }
    const finish = () => {
      if (start && start.target !== node) {
        start.target.removeEventListener('touchmove', onMove)
      }
      start?.target.removeEventListener('touchend', onEnd)
      start?.target.removeEventListener('touchcancel', onCancel)
      start = null
      handled = null
      document.removeEventListener('touchstart', onCancel, { capture: true })
      if (painted) {
        painted = null
        swipeSelecting.current = false
        // Nothing to offer, as for a swipe over blank space, would still hold the sidebar shut.
        if (!document.getSelection()?.toString().trim()) {
          clearMobileNativeChatSelection()
        }
        document.dispatchEvent(new Event('selectionchange'))
      }
    }
    // Something else took the touch, as the iPhone's back swipe does, so nothing was chosen.
    const onCancel = () => {
      if (painted) {
        clearMobileNativeChatSelection()
      }
      finish()
    }
    const letGo = () => {
      node.removeAttribute(SELECTABLE_ATTRIBUTE)
      document.removeEventListener('selectionchange', release)
      document.removeEventListener('pointerdown', onPress, { capture: true })
      document.removeEventListener('pointerup', onLift, { capture: true })
    }
    const stands = () => selected()?.getRangeAt(0).intersectsNode(node) === true
    // Gives the reply back its long press once its selection is gone.
    const release = () => {
      if (!painted && !stands()) {
        letGo()
      }
    }
    // A tap anywhere else puts the selection away: the browser keeps it when the tap lands on text
    // that can't be selected, and the sidebar won't swipe open while anything is. Not a `click`,
    // which iOS may not send for blank space.
    const onPress = (event: PointerEvent) => {
      const kept =
        event.target instanceof Element && event.target.closest(KEEPS_SELECTION_SELECTOR) !== null
      press =
        kept || nearHandles(event.clientX, event.clientY)
          ? null
          : { x: event.clientX, y: event.clientY, at: event.timeStamp }
    }
    const onLift = (event: PointerEvent) => {
      if (
        press &&
        event.timeStamp - press.at < LONG_PRESS_MS &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < SLOP
      ) {
        clearMobileNativeChatSelection()
      }
      press = null
    }
    const { touchAction } = node.style
    if (swipe === 'sideways') {
      node.style.touchAction = 'pan-y pinch-zoom'
    }
    node.addEventListener('touchstart', onStart, { passive: true })
    // Not passive: a painting finger must not scroll the page.
    node.addEventListener('touchmove', onMove, { passive: false })
    return () => {
      finish()
      // Once its text is off-limits again, a selection left here would be invisible and block the sidebar.
      if (node.hasAttribute(SELECTABLE_ATTRIBUTE) && stands()) {
        clearMobileNativeChatSelection()
      }
      letGo()
      node.style.touchAction = touchAction
      node.removeEventListener('touchstart', onStart)
      node.removeEventListener('touchmove', onMove)
    }
  }, [source, swipe])
}
