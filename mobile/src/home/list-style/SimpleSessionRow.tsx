import { Pin, X } from 'lucide-react-native'
import { memo } from 'react'
import { Text, View } from 'react-native'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { useMobileAgentHostScope } from '../../agents/mobile-agent-host-context'
import { useMobileRegisteredAgentLabelsVersion } from '../../agents/use-mobile-tui-agent-label'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { unreadTone } from '#shared/agent-status/presentation/unread-tone'
import { agentStatusGlyph } from '../../agents/agent-row-glyph'
import { AgentAgedPressable, AgentRelativeTime } from '../../agents/presentation/AgentRelativeTime'
import { readSwipeAction } from '../../agents/agent-row-swipe-actions'
import { AgentSpinner } from '../../agents/presentation/AgentSpinner'
import { agentTurnHitUsageLimit } from '#shared/agent-status/lifecycle/agent-turn-usage-limit'
import { unreadToneColor } from '../../agents/presentation/UnreadDot'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import { LIST_LEADING_SLOT } from '../../components/list/ListRow'
import { LitRow } from '../../components/list/LitRow'
import { SwipeRowActions, type SwipeRowAction } from '../../components/list/SwipeRowActions'
import type { HostRowGround } from '../../host-screen/workspace-list/host-workspace-header'
import type { Translate } from '../../i18n/mobile-i18n'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useIsBeside, useNothingBeside } from '../../navigation/open-beside'
import { triggerMediumImpact } from '../../platform/haptics/haptics'
import { spacing, type, type MobilePalette } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useTitleLine } from '../../theme/use-title-line'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import { areStructurallyEqual } from '../../worktree/catalog/structural-equality'
import {
  canSetSessionRead,
  sessionProgress,
  sessionRowLines,
  sessionUnread,
  useSessionDotState
} from '../../worktree/row-presentation/simple-session-row-state'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { SessionTitle } from './SessionTitle'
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
  /** The paired computer, on a list that mixes them. */
  computerId?: string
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
  ground: HostRowGround
  /** False while its computer can't confirm the row's state. */
  statusLive: boolean
  onPress: (item: Worktree, paneKey?: string) => void
  onLongPress?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
  /** The page's stand-in for the long press and the swipes; the long press when absent. */
  onMore?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
  onClose?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
  onSetRead?: (item: Worktree, agent: RuntimeWorktreeAgentRow, read: boolean) => void
}) {
  const { item, agent, depth, onClose, onLongPress, onSetRead, onToggleSubagents } = props
  const onMore = props.onMore ?? onLongPress
  const subagentCount = props.subagentCount ?? 0
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const titleLine = useTitleLine()
  const beside = useIsBeside(props.computerId, item.worktreeId, agent.paneKey)
  const ground = useNothingBeside() && item.isActive ? colors.bgPanel : colors[props.ground]
  const dotState = useSessionDotState(agent) ?? 'idle'
  const progress = dotState === 'working' ? sessionProgress(agent) : undefined
  const agentHost = useMobileAgentHostScope()
  useMobileRegisteredAgentLabelsVersion(agentHost)
  const { title, detail } = sessionRowLines(agent, agentHost)
  const running = dotState === 'working' || dotState === 'monitoring'
  // A running session isn't unread, whatever an older host's workspace mark says.
  const unread = !running && sessionUnread(item, agent)
  const limited = dotState === 'failed' && agentTurnHitUsageLimit(agent.mainAgent?.failure)
  const tone = unread ? unreadTone(dotState, limited) : null
  // Sub-agents share their session's tab, or none; the pin is the session's.
  const pinned = props.last === undefined && agent.tab?.pinned === true
  const read =
    onSetRead && canSetSessionRead(agent, dotState)
      ? readSwipeAction(unread, () => onSetRead(item, agent, unread), colors, t)
      : undefined
  const close = onClose
    ? closeSessionSwipeAction(title, () => onClose(item, agent), colors, t)
    : undefined
  const spoken = [
    title,
    detail,
    agentStateLabel(props.statusLive ? dotState : 'unverifiable', t),
    progress === undefined ? null : `${Math.round(progress)}%`,
    unread ? t('agents.list.unread', 'Unread') : null,
    pinned ? t('worktree.workspaceListSections.pinned', 'Pinned') : null
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <SwipeRowActions enabled={!props.isReadOnly} leading={read} trailing={close}>
      {(guardPress) => (
        <View style={[styles.cell, { backgroundColor: ground }]}>
          {beside ? <LitRow /> : null}
          {props.passing.map((line) => (
            <LineageRail key={line} depth={line} fades={false} />
          ))}
          {props.last === undefined ? null : <LineageRail depth={depth} fades={props.last} />}
          {props.subagentsOpen ? (
            <LineageRail depth={depth + 1} fades={false} top={RAIL_SESSION_TOP} />
          ) : null}
          <AgentAgedPressable
            accessibilityRole="button"
            aria-current={beside || undefined}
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
              props.isReadOnly
                ? undefined
                : [
                    ...(onLongPress
                      ? [
                          {
                            name: 'longpress',
                            label: t('chat.message.moreActions', 'More actions')
                          }
                        ]
                      : []),
                    ...(read ? [{ name: 'read', label: read.accessibilityLabel }] : []),
                    ...(close ? [{ name: 'close', label: close.accessibilityLabel }] : [])
                  ]
            }
            onAccessibilityAction={({ nativeEvent: { actionName } }) => {
              if (actionName === 'longpress') {
                onLongPress?.(item, agent)
              } else if (actionName === 'read') {
                read?.onPress()
              } else if (actionName === 'close') {
                close?.onPress()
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
                limited={limited}
                progress={progress}
              />
            </View>
            <View style={styles.text}>
              <View style={styles.line}>
                <SessionTitle
                  title={title}
                  sessionId={chatPaneKeySessionId(agent.paneKey)}
                  ground={ground}
                  style={[
                    styles.title,
                    dotState === 'idle' && !unread && styles.titleQuiet,
                    tone && [styles.titleUnread, { color: unreadToneColor(colors, tone) }]
                  ]}
                />
                {pinned ? <Pin size={12} color={colors.textMuted} /> : null}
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
          {onMore && !props.isReadOnly ? (
            <RowMoreButton subject={title} onPress={guardPress(() => onMore(item, agent))} />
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
  cell: { flexDirection: 'row' },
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
    fontWeight: '400',
    color: colors.textPrimary
  },
  titleQuiet: { color: colors.textMuted },
  titleUnread: { fontWeight: '600' },
  detail: { ...type.rowSubtitle, flex: 1, minWidth: 0, color: colors.textMuted },
  when: { ...type.meta, flexShrink: 0, color: colors.textMuted },
  toned: { opacity: 0.55 }
}))
