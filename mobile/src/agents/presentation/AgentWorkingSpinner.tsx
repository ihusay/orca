import { Animated, View, type ViewStyle } from 'react-native'
import { useWorkingRingRotation } from '../../components/motion/use-working-motion'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { radii } from '../../theme/mobile-theme'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { useAgentRowVisible, useAgentSpinnerActive } from './agent-spinner-visibility'

export const WORKING_BADGE_SIZE = 8

/** The phone's working mark: a green dot with an arc turning around it, a still full ring under Reduce Motion. */
export function AgentWorkingSpinner({
  size,
  style,
  paused,
  visibilityKey
}: {
  size: number
  style?: ViewStyle
  paused?: boolean
  visibilityKey?: string
}) {
  const colors = useMobileColors()
  const active = useAgentSpinnerActive()
  const visible = useAgentRowVisible(visibilityKey)
  const reduced = useReduceMotion()
  const ring = useWorkingRingRotation(active && visible && !paused && !reduced)
  const track = reduced ? colors.agentWorking : colors.agentWorkingTrack
  const dotInset = size * 0.3
  return (
    <View aria-hidden style={[style, { width: size, height: size }]}>
      <Animated.View
        ref={ring.ref}
        style={[
          {
            width: size,
            height: size,
            borderRadius: radii.pill,
            // Thinner below 10pt, or the ring closes up on its centre dot.
            borderWidth: size >= 10 ? 1.3 : 1,
            borderTopColor: colors.agentWorking,
            borderRightColor: colors.agentWorking,
            borderBottomColor: track,
            borderLeftColor: track
          },
          reduced ? undefined : ring.style
        ]}
      />
      <View
        style={{
          position: 'absolute',
          top: dotInset,
          right: dotInset,
          bottom: dotInset,
          left: dotInset,
          borderRadius: radii.pill,
          backgroundColor: colors.agentWorking
        }}
      />
    </View>
  )
}
