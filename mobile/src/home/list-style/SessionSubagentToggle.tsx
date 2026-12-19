import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { Pressable, Text } from 'react-native'
import type { AgentMarkBadge } from '#shared/agent-status/presentation/agent-mark-badge'
import { badgeColor } from '../../agents/presentation/AgentBadgedIcon'
import { UnreadDot } from '../../agents/presentation/UnreadDot'
import type { Translate } from '../../i18n/mobile-i18n'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { pressedStyle, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

export type SubagentToggleBadge = Extract<AgentMarkBadge, 'needs' | 'failed' | 'unread' | null>

function spokenBadge(badge: NonNullable<SubagentToggleBadge>, t: Translate): string {
  return badge === 'unread'
    ? t('agents.list.unread', 'Unread')
    : agentStateLabel(badge === 'needs' ? 'permission' : 'failed', t)
}

/** "+2 ›" at a session's end, a control of its own beside the row, that opens its sub-agents. */
export function SessionSubagentToggle({
  count,
  open,
  badge,
  onPress
}: {
  count: number
  open: boolean
  badge: SubagentToggleBadge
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
      accessibilityLabel={badge ? `${label}, ${spokenBadge(badge, t)}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.toggle, pressed && pressedStyle]}
    >
      {badge ? <UnreadDot style={{ backgroundColor: badgeColor(colors, badge) }} /> : null}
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
