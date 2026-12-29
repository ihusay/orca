import { useEffect, useRef, useState } from 'react'
import { clearMobileNativeChatSelection } from './use-mobile-native-chat-selection-quote'
import type { MobileNativeChatSelectedPassage } from './use-mobile-native-chat-selection-quote'

// Longer than the gap a phone leaves between lifting the finger and the click it stands for.
const RELEASE_MS = 600

/** Reads the selected passage as the finger lands: a touch page may drop the selection, and with it
 *  the button, before the press completes. */
export function useHeldSelection(read: () => MobileNativeChatSelectedPassage | null): {
  held: MobileNativeChatSelectedPassage | null
  pressIn: () => void
  pressOut: () => void
  /** The passage for a completed press; clears the selection, whose handles would cover the sheet. */
  take: () => MobileNativeChatSelectedPassage | null
} {
  const [held, setHeld] = useState<MobileNativeChatSelectedPassage | null>(null)
  // A quick press can complete before `held` redraws.
  const latest = useRef<MobileNativeChatSelectedPassage | null>(null)
  const hold = (passage: MobileNativeChatSelectedPassage | null) => {
    latest.current = passage
    setHeld(passage)
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return {
    held,
    pressIn: () => {
      clearTimeout(timer.current)
      hold(read())
    },
    pressOut: () => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => hold(null), RELEASE_MS)
    },
    take: () => {
      clearTimeout(timer.current)
      const passage = latest.current ?? read()
      hold(null)
      if (passage) {
        clearMobileNativeChatSelection()
      }
      return passage
    }
  }
}
