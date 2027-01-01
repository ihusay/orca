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
// A finger down this long before the swipe is resting, as a thumb holding the phone does. The two of
// a pinch land closer together.
const RESTING_MS = 250
// It also stays about where it was.
const RESTING_REACH = 6
// Text chosen by a swipe is selectable while it stays chosen (mobile-web-app-page-styles.mjs).
const SELECTABLE_ATTRIBUTE = 'data-orca-swipe-select'

// When each finger landed, by its id, which browsers reuse.
const landedAt = new Map<number, number>()
if (typeof document !== 'undefined') {
  document.addEventListener(
    'touchstart',
    (event) => {
      for (const { identifier } of event.changedTouches) {
        landedAt.set(identifier, event.timeStamp)
      }
    },
    { capture: true, passive: true }
  )
  const lifted = (event: TouchEvent) => {
    for (const { identifier } of event.changedTouches) {
      landedAt.delete(identifier)
    }
  }
  document.addEventListener('touchend', lifted, { capture: true, passive: true })
  document.addEventListener('touchcancel', lifted, { capture: true, passive: true })
}

const findTouch = (touches: TouchList, id: number): Touch | undefined =>
  Array.from(touches).find(({ identifier }) => identifier === id)

/** The finger that just landed, if any others are only resting. */
function swipingTouch(event: TouchEvent): Touch | null {
  const touch = event.changedTouches[0]
  return touch &&
    event.changedTouches.length === 1 &&
    Array.from(event.touches).every(
      ({ identifier }) =>
        identifier === touch.identifier ||
        event.timeStamp - (landedAt.get(identifier) ?? event.timeStamp) >= RESTING_MS
    )
    ? touch
    : null
}

const stillResting = (resting: readonly Touch[], touches: TouchList): boolean =>
  resting.every(({ identifier, clientX, clientY }) => {
    const now = findTouch(touches, identifier)
    return !now || Math.hypot(now.clientX - clientX, now.clientY - clientY) < RESTING_REACH
  })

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
    let start: {
      id: number
      x: number
      y: number
      at: number
      target: HTMLElement
      resting: Touch[]
    } | null = null
    // The words the swipe began on and last reached, in the reply's text as it was then.
    let painted: { from: SwipeWords; to: SwipeWords; text: string } | null = null
    let press: { x: number; y: number; at: number } | null = null
    // The last move handled: one that reaches both the target and the reply counts once.
    let handled: TouchEvent | null = null
    const onStart = (event: TouchEvent) => {
      // Another finger landing changes nothing once this one is choosing.
      if (painted && start && findTouch(event.touches, start.id)) {
        return
      }
      finish()
      const touch = swipingTouch(event)
      if (
        !touch ||
        !(event.target instanceof HTMLElement) ||
        nearHandles(touch.clientX, touch.clientY)
      ) {
        return
      }
      const { target } = event
      start = {
        id: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        at: event.timeStamp,
        target,
        resting: Array.from(event.touches).filter(
          ({ identifier }) => identifier !== touch.identifier
        )
      }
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
      const touch = start && findTouch(event.touches, start.id)
      if (!start || !touch || event === handled) {
        return
      }
      handled = event
      // A move the page can't hold still is a scroll, except beside a resting finger, where none can be.
      if (!painted && !event.cancelable && start.resting.length === 0) {
        onCancel()
        return
      }
      const { clientX: x, clientY: y } = touch
      if (!painted) {
        const began = stillResting(start.resting, event.touches)
          ? begins(x - start.x, y - start.y, event.timeStamp)
          : false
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
    const onEnd = (event: TouchEvent) => {
      if (start && findTouch(event.touches, start.id)) {
        return
      }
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
