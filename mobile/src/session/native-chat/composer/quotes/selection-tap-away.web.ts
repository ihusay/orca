import { KEEPS_SELECTION_SELECTOR } from './keep-selection-props'
import { swipeSelecting } from './mobile-native-chat-swipe-selecting'
import { rangeTextRects } from './range-text-rects'

// The same feel as the swipe that opens the sidebar (sidebar-swipe-handoff.ts).
export const SLOP = 10
// Holding still this long first is a long press, which the browser or the message menu owns.
export const LONG_PRESS_MS = 400
// A touch this near a selection's ends is after its handles.
const HANDLE_REACH = 28

export const selected = (): Selection | null => {
  const selection = document.getSelection()
  return selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection : null
}

export function nearHandles(x: number, y: number): boolean {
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

type SelectionEnds = [Node | null, number, Node | null, number]

const selectionEnds = ({ anchorNode, anchorOffset, focusNode, focusOffset }: Selection) =>
  [anchorNode, anchorOffset, focusNode, focusOffset] satisfies SelectionEnds

/** A tap anywhere else puts away a selection `watches` accepts: the browser keeps it when the tap lands
 *  on text that can't be selected, and the sidebar won't swipe open while anything is. Not a `click`,
 *  which iOS may not send for blank space. Returns its removal. */
export function watchSelectionTapAway(watches: (selection: Selection) => boolean): () => void {
  let press: { id: number; x: number; y: number; at: number; ends: SelectionEnds } | null = null
  const onPress = (event: PointerEvent) => {
    const { clientX: x, clientY: y } = event
    const selection = selected()
    const kept =
      event.target instanceof Element && event.target.closest(KEEPS_SELECTION_SELECTOR) !== null
    press =
      selection && watches(selection) && !kept && !nearHandles(x, y)
        ? { id: event.pointerId, x, y, at: event.timeStamp, ends: selectionEnds(selection) }
        : null
  }
  const onLift = (event: PointerEvent) => {
    const selection = selected()
    if (
      press?.id === event.pointerId &&
      // A mouse press may itself have selected a paragraph or put the caret in the message box.
      selection &&
      selectionEnds(selection).every((end, index) => end === press?.ends[index]) &&
      // A press that paints a selection is no tap, wherever it ends.
      !swipeSelecting.current &&
      event.timeStamp - press.at < LONG_PRESS_MS &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) < SLOP
    ) {
      selection.removeAllRanges()
    }
    press = null
  }
  document.addEventListener('pointerdown', onPress, { capture: true })
  document.addEventListener('pointerup', onLift, { capture: true })
  return () => {
    document.removeEventListener('pointerdown', onPress, { capture: true })
    document.removeEventListener('pointerup', onLift, { capture: true })
  }
}
