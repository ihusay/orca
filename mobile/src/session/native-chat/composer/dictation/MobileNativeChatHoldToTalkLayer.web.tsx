import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { View } from 'react-native'
import { useMobileNativeChatComposerMenuHost } from '../menus/MobileNativeChatComposerMenuHost'
import { HoldToTalkFootContext } from './mobile-native-chat-hold-foot'
import type { HoldToTalkLayerProps } from './MobileNativeChatHoldToTalkLayer'

// A sheet's Modal stands at 9999.
const OVER_SHEETS = 10_000

// The composer's own column clips what rises out of it, so the glow hangs over the whole chat.
export function MobileNativeChatHoldToTalkLayer({
  anchorRef,
  overSheet = false,
  children
}: HoldToTalkLayerProps) {
  const hostRef = useMobileNativeChatComposerMenuHost()
  const [place, setPlace] = useState<{ root: HTMLElement; foot: number } | null>(null)
  useLayoutEffect(() => {
    const root: unknown = overSheet ? document.body : hostRef?.current
    const anchor: unknown = anchorRef.current
    if (!(root instanceof HTMLElement) || !(anchor instanceof HTMLElement)) {
      return
    }
    const measure = () => {
      const { top, height } = anchor.getBoundingClientRect()
      // A composer hidden meanwhile has no place to rise from.
      setPlace(height > 0 ? { root, foot: root.getBoundingClientRect().bottom - top } : null)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    observer.observe(anchor)
    return () => observer.disconnect()
  }, [anchorRef, hostRef, overSheet])
  return place
    ? createPortal(
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: overSheet ? OVER_SHEETS : 2,
            justifyContent: 'flex-end',
            pointerEvents: 'box-none'
          }}
        >
          <HoldToTalkFootContext value={place.foot}>{children}</HoldToTalkFootContext>
        </View>,
        place.root
      )
    : null
}
