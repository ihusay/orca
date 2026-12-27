import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { Pressable, Text, View } from 'react-native'
import {
  moreUrgentAgentMarkBadge,
  type AgentMarkBadge
} from '#shared/agent-status/presentation/agent-mark-badge'
import { radii, spacing } from '../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import type { MainSession } from '../workspace-main-sessions'
import { AgentBadgedIcon } from '../../../agents/presentation/AgentBadgedIcon'
import { MobileAgentIcon } from '../../../components/icons/MobileAgentIcon'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'

const MAX_VISIBLE_AGENTS = 8

type Props = {
  sessions: readonly MainSession[]
  /** Each session's most urgent badge, sub-agents included, in the same order. */
  badges: readonly AgentMarkBadge[]
  expanded: boolean
  onToggle: () => void
}

export function WorktreeAgentSummary({ sessions, badges, expanded, onToggle }: Props) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const visible = sessions.slice(0, MAX_VISIBLE_AGENTS)
  const hidden = badges.slice(MAX_VISIBLE_AGENTS)
  const subject = `${sessions.length} agents`
  const unread = badges.includes('unread')

  return (
    <Pressable
      style={({ pressed }) => [
        styles.summary,
        !expanded && styles.summaryCollapsed,
        pressed && styles.summaryPressed
      ]}
      accessibilityRole="button"
      accessibilityLabel={[
        `${expanded ? 'Collapse' : 'Expand'} ${subject}`,
        unread ? t('agents.list.unread', 'Unread') : null
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityState={{ expanded }}
      onPress={(event) => {
        event.stopPropagation()
        onToggle()
      }}
    >
      {expanded ? (
        <Text style={styles.expandedLabel}>{subject}</Text>
      ) : (
        <View style={styles.agentIcons}>
          {visible.map(({ row }, index) => (
            <AgentBadgedIcon
              key={row.paneKey}
              badge={badges[index] ?? null}
              ground={colors.bgRaised}
            >
              <MobileAgentIcon agentId={row.agentType ?? ''} size={13} />
            </AgentBadgedIcon>
          ))}
          {hidden.length > 0 ? (
            <AgentBadgedIcon
              badge={hidden.reduce(moreUrgentAgentMarkBadge, null)}
              ground={colors.bgRaised}
            >
              <Text style={styles.hiddenCount}>+{hidden.length}</Text>
            </AgentBadgedIcon>
          ) : null}
        </View>
      )}
      {expanded ? (
        <ChevronDown size={12} color={colors.textMuted} />
      ) : (
        <ChevronRight size={12} color={colors.textMuted} />
      )}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  summary: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.control
  },
  summaryCollapsed: {
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgRaised
  },
  summaryPressed: {
    opacity: 0.72
  },
  expandedLabel: {
    flex: 1,
    paddingLeft: spacing.xs,
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted
  },
  agentIcons: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  hiddenCount: {
    fontSize: 10,
    color: colors.textMuted
  }
}))
