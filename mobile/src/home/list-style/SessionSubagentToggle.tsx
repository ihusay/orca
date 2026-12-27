import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { Pressable, Text } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { pressedStyle, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

/** "+2 ›" at a session's end, a control of its own beside the row, that opens its sub-agents. */
export function SessionSubagentToggle({
  count,
  open,
  onPress
}: {
  count: number
  open: boolean
  onPress: () => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const Chevron = open ? ChevronDown : ChevronRight
  const label = open
    ? count === 1
      ? t('components.worktreeAgentList.hideChildAgents_one', 'Hide {{count}} child agent', {
          count
        })
      : t('components.worktreeAgentList.hideChildAgents_other', 'Hide {{count}} child agents', {
          count
        })
    : count === 1
      ? t('components.worktreeAgentList.showChildAgents_one', 'Show {{count}} child agent', {
          count
        })
      : t('components.worktreeAgentList.showChildAgents_other', 'Show {{count}} child agents', {
          count
        })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.toggle, pressed && pressedStyle]}
    >
      <Text style={styles.count}>+{count}</Text>
      <Chevron size={13} color={colors.textMuted} />
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  toggle: {
    minWidth: 44,
    paddingLeft: spacing.sm,
    paddingRight: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2
  },
  count: { ...type.meta, color: colors.textMuted, fontVariant: ['tabular-nums'] }
}))
