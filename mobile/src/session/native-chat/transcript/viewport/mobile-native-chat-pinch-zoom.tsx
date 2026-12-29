import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import type { LegacyComposedGesture, TouchData } from 'react-native-gesture-handler'
import { swipeSelecting } from '../../composer/quotes/mobile-native-chat-swipe-selecting'
import {
  clampNativeChatTextSize,
  nativeChatFontScale,
  updateNativeChatTextSettings,
  useNativeChatTextSettingsFollowingShell
} from '../../preferences/native-chat-text-settings'

// How far each finger must move before two of them are a pinch. A thumb resting on the chat while
// another finger swipes stays within it. (mobile-browser-frame-state.ts asks the same.)
const BOTH_FINGERS_MOVED_PX = 6

/** Whether every finger down has moved. */
function createFingerTravel() {
  const starts = new Map<number, { x: number; y: number }>()
  const moved = new Set<number>()
  return {
    down: (touches: readonly TouchData[]) => {
      // All start over: one that scrolled before this finger landed may be resting now.
      moved.clear()
      starts.clear()
      for (const { id, absoluteX: x, absoluteY: y } of touches) {
        starts.set(id, { x, y })
      }
    },
    move: (touches: readonly TouchData[]) => {
      for (const { id, absoluteX, absoluteY } of touches) {
        const from = starts.get(id)
        if (from && Math.hypot(absoluteX - from.x, absoluteY - from.y) >= BOTH_FINGERS_MOVED_PX) {
          moved.add(id)
        }
      }
    },
    up: (touches: readonly TouchData[]) => {
      for (const { id } of touches) {
        starts.delete(id)
        moved.delete(id)
      }
    },
    clear: () => {
      starts.clear()
      moved.clear()
    },
    allMoved: () => starts.size > 1 && moved.size === starts.size
  }
}

// A pinch steps the saved text size in whole points, previews here, and saves once on release for every chat.
// Each step remeasures the whole list, so frame-level scales would repaint recycled iOS paragraphs with stale clipped content.
export function useMobileNativeChatPinchGesture(): {
  fontScale: number
  pinchGesture: LegacyComposedGesture
} {
  const { size } = useNativeChatTextSettingsFollowingShell()
  const [pinched, setPinched] = useState<number | null>(null)
  const saved = useRef(size)
  useEffect(() => {
    saved.current = size
  }, [size])
  const live = useRef<number | null>(null)
  // The size and scale the pinch began from; null until both fingers have moved.
  const pinchBase = useRef<{ size: number; scale: number } | null>(null)
  const [travel] = useState(createFingerTravel)
  // Run callbacks on JS to access React state safely; simultaneous native scrolling keeps active lists from stealing pinch recognition.
  const pinchGesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Native(),
        Gesture.Pinch()
          .runOnJS(true)
          .onTouchesDown((e) => {
            // The first finger down starts over, in case an earlier one's lift was missed.
            if (e.numberOfTouches === e.changedTouches.length) {
              travel.clear()
            }
            travel.down(e.allTouches)
          })
          .onTouchesMove((e) => travel.move(e.changedTouches))
          .onTouchesUp((e) => {
            travel.up(e.changedTouches)
            pinchBase.current = null
          })
          .onTouchesCancelled(() => travel.clear())
          .onUpdate((e) => {
            if (swipeSelecting.current) {
              return
            }
            if (!pinchBase.current) {
              if (!travel.allMoved()) {
                return
              }
              pinchBase.current = { size: live.current ?? saved.current, scale: e.scale }
            }
            const { size: from, scale } = pinchBase.current
            live.current = clampNativeChatTextSize((from * e.scale) / scale)
            setPinched(live.current)
          })
          .onFinalize(() => {
            const next = live.current
            live.current = null
            pinchBase.current = null
            if (next !== null && next !== saved.current) {
              void updateNativeChatTextSettings({ size: next })
            }
            setPinched(null)
          })
      ),
    [travel]
  )

  return { fontScale: nativeChatFontScale(pinched ?? size), pinchGesture }
}

// Web: gesture handler 3 defaults to touch-action: none (froze touch scrolling); auto would let a pinch zoom the page instead of the text.
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: valid CSS that the handler copies verbatim to style.touchAction; its union lists single keywords only.
const PAN_WITHOUT_PAGE_ZOOM = 'pan-x pan-y' as ComponentProps<typeof GestureDetector>['touchAction']

// Web: gesture handler 3 also cancels contextmenu by default, which drops Android WebView's Copy menu for selected text.
export function MobileNativeChatPinchZoom({
  gesture,
  children
}: {
  gesture: LegacyComposedGesture
  children: ReactNode
}) {
  return (
    <GestureDetector gesture={gesture} touchAction={PAN_WITHOUT_PAGE_ZOOM} enableContextMenu>
      {children}
    </GestureDetector>
  )
}
