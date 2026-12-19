import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { Pressable, Text, View } from 'react-native'
import type { RuntimeWorktreeAgentRow } from '../../../../../src/shared/worktree/catalog/runtime-worktree-contracts'
import { unreadTone } from '../../../../../src/shared/agent-status/presentation/unread-tone'
import { radii, spacing } from '../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { agentDotState } from '../agent-row-display'
import { AgentStateDot } from '../../../agents/presentation/AgentStateDot'
import { UnreadDot } from '../../../agents/presentation/UnreadDot'
import { MobileAgentIcon } from '../../../components/icons/MobileAgentIcon'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'

const MAX_VISIBLE_AGENTS = 8

type Props = {
  agents: RuntimeWorktreeAgentRow[]
  expanded: boolean
  /** Root pane keys whose agent, or a descendant under it, finished unread. */
  unreadRootKeys: ReadonlySet<string>
  now: number
  onToggle: () => void
}

export function WorktreeAgentSummary({ agents, expanded, unreadRootKeys, now, onToggle }: Props) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const visibleAgents = agents.slice(0, MAX_VISIBLE_AGENTS)
  const hiddenCount = agents.length - visibleAgents.length
  const subject = `${agents.length} agents`
  // The state dot beside the icon already says needs-you, failed, and live working, which outrank unread.
  const showsUnread = (agent: RuntimeWorktreeAgentRow): boolean => {
    if (!unreadRootKeys.has(agent.paneKey)) {
      return false
    }
    const dotState = agentDotState(agent, now)
    const tone = unreadTone(dotState)
    return (
      tone !== 'needs' && tone !== 'failed' && dotState !== 'working' && dotState !== 'monitoring'
    )
  }
  const unread = unreadRootKeys.size > 0
  const hiddenUnread = agents
    .slice(MAX_VISIBLE_AGENTS)
    .some((agent) => unreadRootKeys.has(agent.paneKey))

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
          {visibleAgents.map((agent) => (
            <View key={agent.paneKey} style={styles.agentStatus}>
              <AgentStateDot state={agentDotState(agent, now)} />
              <View>
                {agent.agentType ? <MobileAgentIcon agentId={agent.agentType} size={13} /> : null}
                {showsUnread(agent) ? <UnreadDot style={styles.unreadDot} /> : null}
              </View>
            </View>
          ))}
          {hiddenCount > 0 ? <Text style={styles.hiddenCount}>+{hiddenCount}</Text> : null}
          {hiddenUnread ? <UnreadDot /> : null}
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
  unreadDot: {
    position: 'absolute',
    right: -2,
    bottom: -2
  },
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
    gap: spacing.xs
  },
  agentStatus: {
    height: 19,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.bgPanel
  },
  hiddenCount: {
    fontSize: 10,
    color: colors.textMuted
  }
}))
