import { X } from 'lucide-react-native'
import { memo } from 'react'
import { Text, View } from 'react-native'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { unreadTone } from '#shared/agent-status/presentation/unread-tone'
import { agentStatusGlyph } from '../../agents/agent-row-glyph'
import { AgentAgedPressable, AgentRelativeTime } from '../../agents/presentation/AgentRelativeTime'
import { AgentSpinner } from '../../agents/presentation/AgentSpinner'
import { unreadToneColor } from '../../agents/presentation/UnreadDot'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import { LIST_LEADING_SLOT } from '../../components/list/ListRow'
import { SwipeRowActions, type SwipeRowAction } from '../../components/list/SwipeRowActions'
import type { Translate } from '../../i18n/mobile-i18n'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { triggerMediumImpact } from '../../platform/haptics/haptics'
import { spacing, type, type MobilePalette } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useTitleLine } from '../../theme/use-title-line'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import { areStructurallyEqual } from '../../worktree/catalog/structural-equality'
import {
  sessionProgress,
  sessionRowLines,
  sessionUnread,
  useSessionDotState
} from '../../worktree/row-presentation/simple-session-row-state'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { LINEAGE_STEP, LineageRail } from './LineageRail'
import { RowMoreButton } from './RowMoreButton'
import { SessionSubagentToggle, type SubagentToggleBadge } from './SessionSubagentToggle'

export function closeSessionSwipeAction(
  title: string,
  onPress: () => void,
  colors: MobilePalette,
  t: Translate
): SwipeRowAction {
  return {
    label: t('common.close', 'Close'),
    accessibilityLabel: t('session.tabsSheet.closeTab', 'Close {{title}}', { title }),
    icon: X,
    background: colors.statusRed,
    foreground: colors.onStatusRed,
    onPress
  }
}

/** One session under an open workspace, or a sub-agent with its own pane under that: its state, title and mark, then its prompt and age. */
export const SimpleSessionRow = memo(function SimpleSessionRow(props: {
  item: Worktree
  agent: RuntimeWorktreeAgentRow
  /** Lineage depth: its workspace's own, or one more for a sub-agent. */
  depth: number
  /** Sub-agents only: whether it ends their line, which then fades out. A session draws no line. */
  last?: boolean
  /** Depths whose own lines run on past this row. */
  passing: readonly number[]
  subagentCount?: number
  subagentsOpen?: boolean
  /** What its closed sub-agents want seen. */
  subagentsBadge?: SubagentToggleBadge
  onToggleSubagents?: (paneKey: string) => void
  dimmed?: boolean
  isReadOnly?: boolean
  onPress: (item: Worktree, paneKey?: string) => void
  onLongPress?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
  onClose?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
}) {
  const { item, agent, depth, onClose, onLongPress, onToggleSubagents } = props
  const subagentCount = props.subagentCount ?? 0
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const titleLine = useTitleLine()
  const dotState = useSessionDotState(agent) ?? 'idle'
  const progress = dotState === 'working' ? sessionProgress(agent) : undefined
  const { title, detail } = sessionRowLines(agent)
  const running = dotState === 'working' || dotState === 'monitoring'
  // A running session isn't unread, whatever an older host's workspace mark says.
  const unread = !running && sessionUnread(item, agent)
  const tone = unread ? unreadTone(dotState) : null
  const spoken = [
    title,
    detail,
    agentStateLabel(dotState, t),
    progress === undefined ? null : `${Math.round(progress)}%`,
    unread ? t('agents.list.unread', 'Unread') : null
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <SwipeRowActions
      enabled={!props.isReadOnly}
      trailing={
        onClose ? closeSessionSwipeAction(title, () => onClose(item, agent), colors, t) : undefined
      }
    >
      {(guardPress) => (
        <View style={[styles.cell, item.isActive && styles.cellActive]}>
          {props.passing.map((line) => (
            <LineageRail key={line} depth={line} fades={false} />
          ))}
          {props.last === undefined ? null : <LineageRail depth={depth} fades={props.last} />}
          {props.subagentsOpen ? (
            <LineageRail depth={depth + 1} fades={false} top={RAIL_SESSION_TOP} />
          ) : null}
          <AgentAgedPressable
            accessibilityRole="button"
            at={agent.updatedAt}
            spokenLabel={(when) => (when ? `${spoken}, ${when}` : spoken)}
            disabled={props.isReadOnly}
            onPress={guardPress(() => props.onPress(item, agent.paneKey))}
            onLongPress={
              onLongPress
                ? guardPress(() => {
                    triggerMediumImpact()
                    onLongPress(item, agent)
                  })
                : undefined
            }
            delayLongPress={400}
            accessibilityActions={
              onLongPress
                ? [{ name: 'longpress', label: t('chat.message.moreActions', 'More actions') }]
                : undefined
            }
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === 'longpress') {
                onLongPress?.(item, agent)
              }
            }}
            style={({ pressed }) => [
              styles.row,
              subagentCount > 0 && styles.rowBesideToggle,
              { paddingLeft: spacing.lg + depth * LINEAGE_STEP },
              props.dimmed && styles.dimmed,
              pressed && styles.pressed
            ]}
          >
            <View style={[styles.lane, titleLine]}>
              <AgentSpinner
                status={agentStatusGlyph(dotState)}
                finish={unread ? 'unread' : undefined}
                progress={progress}
              />
            </View>
            <View style={styles.text}>
              <View style={styles.line}>
                <Text
                  style={[
                    styles.title,
                    tone && [styles.titleUnread, { color: unreadToneColor(colors, tone) }]
                  ]}
                  numberOfLines={1}
                >
                  {title}
                </Text>
                {agent.agentType ? (
                  <View style={running ? undefined : styles.toned}>
                    <MobileAgentIcon agentId={agent.agentType} size={14} />
                  </View>
                ) : null}
              </View>
              <View style={styles.line}>
                <Text style={styles.detail} numberOfLines={1}>
                  {detail ?? ''}
                </Text>
                <AgentRelativeTime at={agent.updatedAt} style={styles.when} />
              </View>
            </View>
          </AgentAgedPressable>
          {onLongPress && !props.isReadOnly ? (
            <RowMoreButton subject={title} onPress={guardPress(() => onLongPress(item, agent))} />
          ) : null}
          {subagentCount > 0 && onToggleSubagents ? (
            <SessionSubagentToggle
              count={subagentCount}
              open={props.subagentsOpen === true}
              badge={props.subagentsBadge ?? null}
              onPress={guardPress(() => onToggleSubagents(agent.paneKey))}
            />
          ) : null}
        </View>
      )}
    </SwipeRowActions>
  )
}, areStructurallyEqual)

// Below the session's 21 pt state lane, which starts 7 pt down.
const RAIL_SESSION_TOP = 7 + 21 + 4

const stylesSheet = themedStyleSheet((colors) => ({
  cell: { flexDirection: 'row', backgroundColor: colors.bgBase },
  cellActive: { backgroundColor: colors.bgPanel },
  row: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingRight: spacing.lg
  },
  rowBesideToggle: { paddingRight: 0 },
  pressed: { backgroundColor: colors.translucentFill },
  dimmed: { opacity: 0.6 },
  lane: {
    width: LIST_LEADING_SLOT,
    marginTop: 7,
    alignItems: 'center',
    justifyContent: 'center'
  },
  text: { flex: 1, minWidth: 0, paddingVertical: 7, gap: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: {
    ...type.rowTitle,
    flex: 1,
    minWidth: 0,
    fontWeight: '400',
    color: colors.textPrimary
  },
  titleUnread: { fontWeight: '600' },
  detail: { ...type.rowSubtitle, flex: 1, minWidth: 0, color: colors.textMuted },
  when: { ...type.meta, flexShrink: 0, color: colors.textMuted },
  toned: { opacity: 0.55 }
}))
