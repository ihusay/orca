import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { Pressable, Text, type StyleProp, type ViewStyle } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { LINEAGE_STEP } from './LineageRail'

/** The line under a workspace that opens the workspaces under it: "2 child workspaces › · 1 needs you". */
export function WorkspaceFoldLine({
  count,
  needingYou,
  open,
  depth,
  onPress,
  style
}: {
  count: number
  needingYou: number
  open: boolean
  depth: number
  onPress: () => void
  style?: StyleProp<ViewStyle>
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const Chevron = open ? ChevronDown : ChevronRight
  const label =
    count === 1
      ? t('homeWorkspaces.simple.children_one', '{{count}} child workspace', { count })
      : t('homeWorkspaces.simple.children_other', '{{count}} child workspaces', { count })
  const needYou =
    needingYou === 0
      ? null
      : needingYou === 1
        ? t('agents.sections.needYouCount_one', '{{count}} needs you', { count: 1 })
        : t('agents.sections.needYouCount_other', '{{count}} need you', { count: needingYou })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={[label, needYou].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.fold,
        { paddingLeft: spacing.lg + (depth + 1) * LINEAGE_STEP },
        style,
        pressed && styles.pressed
      ]}
    >
      <Text style={styles.text} numberOfLines={1}>
        {label}
        {needYou ? (
          <>
            {' · '}
            <Text style={styles.needYou}>{needYou}</Text>
          </>
        ) : null}
      </Text>
      <Chevron size={13} color={colors.textMuted} />
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  // Reaches up over the row's bottom padding: hitSlop does nothing on the web page or past this line's bounds.
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -16,
    paddingVertical: 10,
    paddingRight: spacing.lg
  },
  pressed: { opacity: 0.6 },
  text: { ...type.rowSubtitle, flexShrink: 1, color: colors.textMuted },
  needYou: { color: colors.agentQuestionText }
}))
