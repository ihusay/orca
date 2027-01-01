import { useContext, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { MobileDictationLiveContext } from '../../../../dictation/mobile-dictation-live-context'
import type { MobileDictationMeter } from '../../../../dictation/recording/mobile-dictation-meter'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { pressedStyle, spacing, typography } from '../../../../theme/mobile-theme'
import { COMPOSER_INSET_TOP } from '../field/mobile-native-chat-composer-styles'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { HOLD_WAVE_HEIGHT, HoldToTalkFootContext } from './mobile-native-chat-hold-foot'
import { MobileNativeChatHoldToTalkGlow } from './MobileNativeChatHoldToTalkGlow'
import type { HoldToTalkPhase } from './use-mobile-native-chat-hold-to-talk'

const QUIET_WAVE: readonly number[] = Array.from({ length: 44 }, () => 0)
const LINE_HEIGHT = 26
const BAR_MIN = 4
const BAR_MAX = 30
// The wave thins out over this many bars at each end.
const BAR_FADE = 7

/** A glow over the composer: the words heard so far, what letting go does, and the voice's wave. */
export function MobileNativeChatHoldToTalkPanel({
  phase,
  text,
  hint
}: {
  phase: HoldToTalkPhase
  text: string
  /** What letting go does, where that is not sending. */
  hint?: string
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const live = useContext(MobileDictationLiveContext)
  const foot = useContext(HoldToTalkFootContext)
  const cancelling = phase === 'cancel'
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      style={styles.panel}
      testID="native-chat-hold-to-talk"
    >
      <MobileNativeChatHoldToTalkGlow cancelling={cancelling} />
      {text ? (
        <View style={styles.words}>
          <Text style={[styles.text, cancelling && styles.textDropped]}>{text}</Text>
        </View>
      ) : null}
      <Text style={styles.hint}>
        {cancelling
          ? t('dictation.hold.releaseToCancel', 'Release to cancel')
          : phase === 'finishing'
            ? t('dictation.hold.finishing', 'Finishing…')
            : (hint ?? t('dictation.hold.send', 'Release to send, slide up to cancel'))}
      </Text>
      <View
        style={[styles.foot, { height: foot }]}
        accessibilityElementsHidden={phase !== 'finishing'}
        importantForAccessibility={phase === 'finishing' ? 'auto' : 'no-hide-descendants'}
      >
        <View style={styles.wave} testID="native-chat-hold-to-talk-wave">
          {phase === 'finishing' ? (
            <>
              <ActivityIndicator size="small" color={colors.onAccent} />
              <Pressable
                accessibilityRole="button"
                onPress={live?.cancel}
                style={({ pressed }) => [styles.drop, pressed && pressedStyle]}
              >
                <Text style={styles.dropLabel}>{t('common.cancel', 'Cancel')}</Text>
              </Pressable>
            </>
          ) : live ? (
            <WaveBars meter={live.meter} />
          ) : null}
        </View>
      </View>
    </Animated.View>
  )
}

function WaveBars({ meter }: { meter: MobileDictationMeter }) {
  const styles = useThemedStyles(stylesSheet)
  const [levels, setLevels] = useState(QUIET_WAVE)
  useEffect(
    () => meter.subscribe(() => setLevels((now) => [...now.slice(1), meter.getSnapshot().level])),
    [meter]
  )
  return levels.map((level, index) => (
    <View
      // oxlint-disable-next-line react-doctor/no-array-index-as-key -- Why: a bar is its place in the wave; the levels move through it.
      key={index}
      style={[
        styles.bar,
        {
          height: BAR_MIN + (BAR_MAX - BAR_MIN) * Math.min(1, level),
          opacity: Math.min(1, (Math.min(index, levels.length - 1 - index) + 1) / BAR_FADE)
        }
      ]}
    />
  ))
}

const stylesSheet = themedStyleSheet((colors) => ({
  panel: { paddingTop: spacing.lg, userSelect: 'none' },
  // A long dictation keeps its newest lines in sight.
  words: {
    maxHeight: 7 * LINE_HEIGHT,
    marginBottom: spacing.lg,
    marginHorizontal: spacing.xl,
    overflow: 'hidden',
    justifyContent: 'flex-end'
  },
  text: {
    flexShrink: 0,
    color: colors.onAccent,
    fontSize: 18,
    fontWeight: '500',
    lineHeight: LINE_HEIGHT,
    textAlign: 'center'
  },
  textDropped: { opacity: 0.6 },
  hint: {
    marginBottom: spacing.sm,
    color: colors.onAccent,
    opacity: 0.85,
    fontSize: typography.metaSize + 1,
    textAlign: 'center'
  },
  foot: { paddingTop: COMPOSER_INSET_TOP },
  wave: {
    height: HOLD_WAVE_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3
  },
  // Where the composer keeps its own cancel, away from the finger that just let go.
  drop: {
    position: 'absolute',
    left: spacing.lg,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md
  },
  dropLabel: { color: colors.onAccent, fontSize: typography.bodySize, fontWeight: '600' },
  bar: { width: 3, borderRadius: 1.5, backgroundColor: colors.onAccent }
}))
