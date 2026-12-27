import { View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

const RADIUS = 6
const LENGTH = 2 * Math.PI * RADIUS
// As on desktop: a 1% arc is too short to see, which reads as no progress shown.
const MIN_VISIBLE_PERCENT = 8

/** The desktop AgentProgressRing: filled clockwise from the top to a program's own percentage. */
export function ProgressRing({ size, percent }: { size: number; percent: number }) {
  const colors = useMobileColors()
  const now = Math.min(100, Math.max(0, Math.round(percent)))
  const arc = now === 0 ? 0 : (Math.max(MIN_VISIBLE_PERCENT, now) / 100) * LENGTH
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${now}%`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={now}
    >
      <Svg width={size} height={size} viewBox="0 0 16 16">
        <Circle
          cx={8}
          cy={8}
          r={RADIUS}
          fill="none"
          stroke={colors.agentWorkingTrack}
          strokeWidth={3}
        />
        <Circle
          cx={8}
          cy={8}
          r={RADIUS}
          fill="none"
          stroke={colors.agentWorking}
          strokeWidth={3}
          strokeDasharray={[arc, LENGTH]}
          transform="rotate(-90 8 8)"
        />
      </Svg>
    </View>
  )
}
