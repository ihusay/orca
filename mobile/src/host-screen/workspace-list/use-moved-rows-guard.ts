import { useCallback, useRef } from 'react'

const MOVED_ROW_WINDOW_MS = 400

/** A tap just after rows moved, or after Close was tapped, lands on whichever session took that place: it does nothing. */
export function useMovedRowsGuard() {
  const movedAt = useRef(0)
  const rowsMoved = useCallback(() => {
    movedAt.current = Date.now()
  }, [])
  const justMoved = useCallback(() => Date.now() - movedAt.current < MOVED_ROW_WINDOW_MS, [])
  return { rowsMoved, justMoved }
}
