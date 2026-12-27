import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { Pressable, Text, View } from 'react-native'
import { radii, spacing } from '../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { agentDotState } from '../agent-row-display'
import { AgentStateDot } from '../../../agents/presentation/AgentStateDot'
import type { MainSession } from '../workspace-main-sessions'
import { MobileAgentIcon } from '../../../components/icons/MobileAgentIcon'

const MAX_VISIBLE_AGENTS = 3

type Props = {
  sessions: readonly MainSession[]
  expanded: boolean
  now: number
  onToggle: () => void
}

export function WorktreeAgentSummary({ sessions, expanded, now, onToggle }: Props) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const visible = sessions.slice(0, MAX_VISIBLE_AGENTS)
  const hiddenCount = sessions.length - visible.length
  const subject = `${sessions.length} agents`

  return (
    <Pressable
      style={({ pressed }) => [
        styles.summary,
        !expanded && styles.summaryCollapsed,
        pressed && styles.summaryPressed
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} ${subject}`}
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
          {visible.map(({ row }) => (
            <View key={row.paneKey} style={styles.agentStatus}>
              <AgentStateDot state={agentDotState(row, now)} />
              {row.agentType ? <MobileAgentIcon agentId={row.agentType} size={13} /> : null}
            </View>
          ))}
          {hiddenCount > 0 ? <Text style={styles.hiddenCount}>+{hiddenCount}</Text> : null}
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
  agentStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2
  },
  hiddenCount: {
    fontSize: 10,
    color: colors.textMuted
  }
}))
