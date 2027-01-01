import { View } from 'react-native'
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg'

const BLUE = { edge: '#2b9bf8', heart: '#0f6ff2' }
const RED = { edge: '#ff6a5c', heart: '#e0342f' }

/** A light rising from the bottom of the screen, solid behind the words and gone above them. */
export function MobileNativeChatHoldToTalkGlow({ cancelling }: { cancelling: boolean }) {
  const { edge, heart } = cancelling ? RED : BLUE
  const id = cancelling ? 'hold-glow-red' : 'hold-glow-blue'
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: '-60%', left: 0, right: 0, bottom: 0 }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={`${id}-edge`}>
            <Stop offset="0.66" stopColor={edge} stopOpacity={1} />
            <Stop offset="0.76" stopColor={edge} stopOpacity={0.75} />
            <Stop offset="0.88" stopColor={edge} stopOpacity={0.25} />
            <Stop offset="1" stopColor={edge} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}-heart`}>
            <Stop offset="0.3" stopColor={heart} stopOpacity={1} />
            <Stop offset="1" stopColor={heart} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {/* Ellipses, since a browser gradient has one radius and takes its shape from what it fills. */}
        <Ellipse cx="50%" cy="100%" rx="130%" ry="100%" fill={`url(#${id}-edge)`} />
        <Ellipse cx="55%" cy="80%" rx="65%" ry="60%" fill={`url(#${id}-heart)`} />
      </Svg>
    </View>
  )
}
