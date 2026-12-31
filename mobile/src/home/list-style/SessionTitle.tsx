import { useId, useState, type ReactNode } from 'react'
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { ArrivalFade } from '../../components/motion/ArrivalFade'
import { MotionView } from '../../components/motion/css-transition'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { useChatTitleRegenerating } from '../../session/tabs/chat-title-regeneration'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { createSweepLoop } from '../../ui/motion/loop-motion'

const SWEEP = createSweepLoop(2400)
// How much of the row's ground covers the title, but for the light's gap in the cover's middle.
const DIM = 0.6
const GAP_HALF = 0.15

/** A session's title. While this device waits for its new one, a light sweeps over the dimmed old one. */
export function SessionTitle(props: {
  title: ReactNode
  /** Null for a terminal, whose title is never regenerated. */
  sessionId: string | null
  /** The row's ground, which dims the title from above. */
  ground: string
  style: StyleProp<TextStyle>
  /** How it shares its line; it takes the rest of the line unless said. */
  boxStyle?: StyleProp<ViewStyle>
}) {
  const styles = useThemedStyles(stylesSheet)
  const regenerating = useChatTitleRegenerating(props.sessionId)
  const reduced = useReduceMotion()
  const [regenerated, setRegenerated] = useState(false)
  if (regenerating && !regenerated) {
    setRegenerated(true)
  }
  const text = (
    <Text style={[props.style, regenerating && reduced && styles.dimmed]} numberOfLines={1}>
      {props.title}
    </Text>
  )
  return (
    <View style={[styles.box, props.boxStyle ?? styles.fill]}>
      <View style={styles.title}>
        {regenerated || regenerating ? (
          <ArrivalFade
            key={regenerating ? 'regenerating' : 'title'}
            animate={!regenerating && !reduced}
          >
            {text}
          </ArrivalFade>
        ) : (
          text
        )}
        {regenerating && !reduced ? <TitleSweep ground={props.ground} /> : null}
      </View>
    </View>
  )
}

function TitleSweep({ ground }: { ground: string }) {
  const styles = useThemedStyles(stylesSheet)
  const gradientId = `sweep-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <View pointerEvents="none" style={styles.sweep}>
      <MotionView style={[styles.cover, SWEEP]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset={0.5 - GAP_HALF} stopColor={ground} stopOpacity={DIM} />
              <Stop offset={0.5} stopColor={ground} stopOpacity={0} />
              <Stop offset={0.5 + GAP_HALF} stopColor={ground} stopOpacity={DIM} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      </MotionView>
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  box: { minWidth: 0 },
  // Not in `box`: native layout keeps `flex` under a `flexGrow` or `flexBasis` that overrides it on the web.
  fill: { flex: 1 },
  // As wide as its words, so the light crosses them and not the empty rest of the line.
  title: { alignSelf: 'flex-start', maxWidth: '100%' },
  dimmed: { opacity: 1 - DIM },
  sweep: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
  // Three titles wide: the loop slides two of them past, so the title stays covered throughout.
  cover: { width: '300%', height: '100%' }
}))
