import type { ReactNode, RefObject } from 'react'
import { View, type HostInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { COMPOSER_INSET_TOP } from '../field/mobile-native-chat-composer-styles'
import { HOLD_WAVE_HEIGHT, HoldToTalkFootContext } from './mobile-native-chat-hold-foot'

export type HoldToTalkLayerProps = {
  /** The composer, which the glow covers and rises out of. */
  anchorRef: RefObject<HostInstance | null>
  /** Over the whole screen, for a field in a sheet that itself covers the chat. */
  overSheet?: boolean
  children: ReactNode
}

export function MobileNativeChatHoldToTalkLayer({ children }: HoldToTalkLayerProps) {
  const { bottom } = useSafeAreaInsets()
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: -bottom, zIndex: 2 }}
    >
      <HoldToTalkFootContext value={COMPOSER_INSET_TOP + HOLD_WAVE_HEIGHT + bottom}>
        {children}
      </HoldToTalkFootContext>
    </View>
  )
}
