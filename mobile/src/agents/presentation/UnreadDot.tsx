import { View, type StyleProp, type ViewStyle } from 'react-native'
import type { UnreadTone } from '../../../../src/shared/agent-status/presentation/unread-tone'
import type { MobilePalette } from '../../theme/mobile-theme'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

export function unreadToneColor(colors: MobilePalette, tone: UnreadTone): string {
  switch (tone) {
    case 'needs':
      return colors.agentQuestionText
    case 'failed':
      return colors.statusRed
    case 'done':
      return colors.unreadText
  }
}

export function UnreadDot({ size = 6, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const colors = useMobileColors()
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.unreadDot
        },
        style
      ]}
    />
  )
}
