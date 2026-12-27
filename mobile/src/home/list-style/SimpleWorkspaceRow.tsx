import { Trash2 } from 'lucide-react-native'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { Text, View, type AccessibilityActionEvent } from 'react-native'
import { unreadTone } from '#shared/agent-status/presentation/unread-tone'
import type { WorktreeStatus } from '../../../../src/shared/worktree/row-display/worktree-status-rollup'
import { AgentAgedPressable, AgentRelativeTime } from '../../agents/presentation/AgentRelativeTime'
import { AgentSpinner } from '../../agents/presentation/AgentSpinner'
import { unreadToneColor } from '../../agents/presentation/UnreadDot'
import { FailedLabel } from '../../components/feedback/FailedLabel'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import { LIST_LEADING_SLOT } from '../../components/list/ListRow'
import { SwipeRowActions, type SwipeRowAction } from '../../components/list/SwipeRowActions'
import { ArrivalFade } from '../../components/motion/ArrivalFade'
import { isFolderWorkspaceRemoval } from '../../host-screen/workspace-actions/workspace-delete-loss'
import { useSharedNowSnapshot } from '../../hooks/use-now'
import type { Translate } from '../../i18n/mobile-i18n'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { triggerMediumImpact } from '../../platform/haptics/haptics'
import { spokenPullRequest } from '../../source-control/review/pull-request/checks/pr-checks-presentation'
import { spacing, type, type MobilePalette } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useTitleLine } from '../../theme/use-title-line'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { emptyChatAgents } from '../../worktree/row-presentation/worktree-host-row-identity'
import { areStructurallyEqual } from '../../worktree/catalog/structural-equality'
import { RowPullRequest } from '../../worktree/row-presentation/RowPullRequest'
import { isWorktreeActive } from '../../worktree/workspace-list/workspace-row-filtering'
import type {
  WorkspaceListItem,
  Worktree,
  WorktreeRowView
} from '../../worktree/workspace-list/workspace-list-types'
import { workspaceActivityAt } from '../../worktree/workspace-list/workspace-activity'
import { LINEAGE_STEP, LineageRail } from './LineageRail'
import { WorkspaceFoldLine } from './WorkspaceFoldLine'
import {
  sessionUnread,
  useSessionDotState
} from '../../worktree/row-presentation/simple-session-row-state'
import {
  hasDecayEligibleRunningAgent,
  runningAgentKindsKey,
  sessionsByRecency,
  simpleWorkspaceChatLines,
  summarizeSimpleAgentKinds
} from '../../worktree/row-presentation/simple-row-chat-lines'
import { WorktreePill } from '../../worktree/row-presentation/WorktreePill'

const MAX_FACES = 3
// Deeper lineage steps stop growing.
const MAX_LINEAGE_STEPS = 2

/** Home's swipe. Git can't remove a primary checkout, as in the row's menu. */
function deleteSwipe(
  item: Worktree,
  onPress: () => void,
  colors: MobilePalette,
  t: Translate
): SwipeRowAction | null {
  if (item.isMainWorktree === true) {
    return null
  }
  const isFolder = isFolderWorkspaceRemoval(item)
  return {
    label: isFolder ? t('common.remove', 'Remove') : t('common.delete', 'Delete'),
    accessibilityLabel: isFolder
      ? t('hostScreen.deleteConfirm.removeTitle', 'Remove workspace')
      : t('common.delete', 'Delete'),
    icon: Trash2,
    background: colors.statusRed,
    foreground: colors.onStatusRed,
    onPress
  }
}

/** A Home row's hold and swipe, for a screen reader. */
function homeRowActions(
  name: string,
  openMenu: (() => void) | undefined,
  swipe: SwipeRowAction | null,
  t: Translate
) {
  const menu = t('agents.list.actions', 'Actions for {{title}}', { title: name })
  return {
    accessibilityActions: [
      { name: 'longpress', label: menu },
      ...(swipe ? [{ name: 'delete', label: swipe.accessibilityLabel }] : [])
    ],
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) =>
      nativeEvent.actionName === 'delete' ? swipe?.onPress() : openMenu?.()
  }
}

/** One workspace on Home: state, worktree pill + latest session title, agent marks, then latest prompt and recency. */
export const SimpleWorkspaceRow = memo(function SimpleWorkspaceRow(props: {
  item: Worktree
  view: WorktreeRowView
  /** Null until a live read says (rows from the phone's store carry no agent state). */
  status: WorktreeStatus | null
  /** The computer, named only when the list spans more than one. */
  computer: string | null
  /** Its project heading already names the project. */
  hideProject?: boolean
  /** Children that need the user, for the parent's children line. */
  childrenNeedingYou: number
  /** The last row under its parent: its lineage line fades out. */
  lastChild?: boolean
  /** The paired computer the row came from, handed back with each act: a kept row object can't be looked up. */
  computerId?: string
  /** The finger has stayed on the row, a moment before its tap ends. */
  onPressIn?: (item: Worktree) => void
  onPress: (item: Worktree, computerId?: string) => void
  onLongPress?: (item: Worktree, computerId?: string) => void
  /** Home's swipe; it only asks. */
  onDelete?: (item: Worktree, computerId?: string) => void
  onToggleLineage?: (item: WorkspaceListItem) => void
  repoColor?: string
}) {
  const { item, view, status } = props
  // What reaches a row already on screen, as a live read's agents do a stored one, fades into its place.
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
  }, [])
  const reduceMotion = useReduceMotion()
  const fadesIn = mounted.current && reduceMotion === false
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const titleLine = useTitleLine()
  // Newest first: right side shows each agent kind once (bright when running), Line 2 shows latest prompt.
  const agents = useMemo(() => sessionsByRecency(item.agents), [item.agents])
  const latest = agents[0]
  // The title is the latest session's, so its tint is that session's too, not another one's.
  const latestState = useSessionDotState(latest)
  const tone = latest && latestState && sessionUnread(item, latest) ? unreadTone(latestState) : null
  const sleeping = status !== null && !isWorktreeActive(item)
  const name = item.displayName.trim() || item.repo.trim()
  const decayClockEnabled = hasDecayEligibleRunningAgent(agents)
  const selectRunningKey = useCallback((now: number) => runningAgentKindsKey(agents, now), [agents])
  const runningKey = useSharedNowSnapshot(
    60_000,
    selectRunningKey,
    decayClockEnabled,
    hasNonEmptyKey
  )
  const emptyKinds = emptyChatAgents(item)
  const agentKinds = useMemo(() => {
    const summarized = summarizeSimpleAgentKinds(agents, runningKey)
    if (!emptyKinds?.length) {
      return summarized
    }
    const seen = new Set(summarized.map((entry) => entry.agentType))
    const extra = emptyKinds
      .filter((agentType) => !seen.has(agentType))
      .map((agentType) => ({ paneKey: `empty:${agentType}`, agentType, running: false }))
    return extra.length > 0 ? [...summarized, ...extra] : summarized
  }, [agents, runningKey, emptyKinds])
  const { sessionTitle, latestPrompt: session } = simpleWorkspaceChatLines(latest, true)
  const failed = status === 'failed'
  const at = workspaceActivityAt(item)
  // A row on another host names it, unless that is the computer already named.
  const host = view.hostContextLabel === props.computer ? null : view.hostContextLabel
  const project = props.hideProject ? null : item.repo
  const where = [project, props.computer, host].filter(Boolean).join(' · ')
  const health = view.hostContextHealthLabel
  const place = (
    <>
      {session ? (
        <ArrivalFade
          animate={fadesIn}
          style={where || health ? styles.sessionCapped : styles.sessionFill}
        >
          <Text style={styles.where} numberOfLines={1}>
            {session}
          </Text>
        </ArrivalFade>
      ) : null}
      {where ? (
        <Text style={[styles.where, styles.whereRest]} numberOfLines={1}>
          {session ? ` · ${where}` : where}
        </Text>
      ) : null}
    </>
  )
  const depth = Math.min(Math.max(0, view.lineageDepth ?? 0), MAX_LINEAGE_STEPS)
  const childCount = view.lineageChildCount ?? 0
  const { onToggleLineage } = props
  const childrenOpen = childCount > 0 && onToggleLineage !== undefined && !view.lineageCollapsed
  const spokenBase = [
    name,
    sessionTitle,
    session,
    item.unread ? t('agents.list.unread', 'Unread') : null,
    item.linkedPR ? spokenPullRequest(item.linkedPR, t) : null,
    failed ? t('agents.sections.failed', 'Failed') : null,
    where,
    health
  ]
    .filter(Boolean)
    .join(', ')
  const { onLongPress, onDelete, computerId } = props
  const longPress = onLongPress
    ? () => {
        triggerMediumImpact()
        onLongPress(item, computerId)
      }
    : undefined
  const deleteAction = onDelete
    ? deleteSwipe(item, () => onDelete(item, computerId), colors, t)
    : null
  return (
    <SwipeRowActions inMenu enabled={deleteAction !== null} trailing={deleteAction ?? undefined}>
      {(guardPress, guardDragRelease) => (
        <View style={[styles.cell, item.isActive && styles.cellActive]}>
          {depth > 0 ? <LineageRail depth={depth} fades={props.lastChild === true} /> : null}
          {childrenOpen ? (
            // Open children hang off a line that starts just under this row's state.
            <LineageRail depth={depth + 1} fades={false} top={RAIL_PARENT_TOP} />
          ) : null}
          <AgentAgedPressable
            accessibilityRole="button"
            at={at ?? 0}
            spokenLabel={(when) =>
              when ? (spokenBase ? `${spokenBase}, ${when}` : when) : spokenBase
            }
            onPressIn={() => props.onPressIn?.(item)}
            onPress={guardPress(() => props.onPress(item, computerId))}
            onLongPress={longPress}
            {...(onDelete && homeRowActions(name, longPress, deleteAction, t))}
            delayLongPress={400}
            style={({ pressed }) => [
              styles.row,
              depth > 0 && { paddingLeft: spacing.lg + depth * LINEAGE_STEP },
              view.dimmed && styles.dimmed,
              pressed && styles.pressed
            ]}
          >
            <View style={[styles.lane, titleLine]}>
              <AgentSpinner
                status={status}
                finish={item.unread ? 'unread' : undefined}
                workingMode={item.workingMode}
                sleeping={sleeping}
                largeQuestion
              />
            </View>
            <View style={styles.text}>
              <View style={styles.titleLine}>
                <WorktreePill
                  label={name}
                  repoColor={props.repoColor}
                  seed={item.repo || name}
                  capped={Boolean(sessionTitle)}
                />
                {sessionTitle ? (
                  <Text
                    style={[
                      styles.title,
                      tone && [styles.titleUnread, { color: unreadToneColor(colors, tone) }]
                    ]}
                    numberOfLines={1}
                  >
                    {sessionTitle}
                  </Text>
                ) : null}
                {item.linkedPR ? (
                  <RowPullRequest number={item.linkedPR.number} state={item.linkedPR.state ?? ''} />
                ) : null}
                <View style={styles.spacer} />
                {failed ? (
                  <FailedLabel />
                ) : agentKinds.length > 0 ? (
                  <ArrivalFade animate={fadesIn} style={styles.faces}>
                    {agentKinds.slice(0, MAX_FACES).map((agent, index) => (
                      <View
                        key={agent.paneKey}
                        style={[
                          styles.face,
                          item.isActive && styles.cellActive,
                          index > 0 && styles.faceStacked
                        ]}
                      >
                        <View style={agent.running ? undefined : styles.toned}>
                          <MobileAgentIcon agentId={agent.agentType} size={14} />
                        </View>
                      </View>
                    ))}
                    {agentKinds.length > MAX_FACES ? (
                      <Text style={styles.more}>+{agentKinds.length - MAX_FACES}</Text>
                    ) : null}
                  </ArrivalFade>
                ) : null}
              </View>
              {session || where || health || at !== null || item.keptLine ? (
                <View style={styles.whereLine}>
                  {health ? (
                    <View style={styles.trouble}>
                      {place}
                      <Text
                        style={[
                          styles.where,
                          styles.health,
                          session || where ? styles.healthAfterName : undefined
                        ]}
                        numberOfLines={1}
                      >
                        {/* On the web a one-line text drops a plain leading space. */}
                        {session || where ? `\u00a0· ${health}` : health}
                      </Text>
                    </View>
                  ) : (
                    place
                  )}
                  {/* Under the agent marks, so the right edge scans for recency. */}
                  {at !== null ? (
                    <ArrivalFade animate={fadesIn} style={styles.when}>
                      <AgentRelativeTime at={at} style={styles.whenText} />
                    </ArrivalFade>
                  ) : null}
                </View>
              ) : null}
            </View>
          </AgentAgedPressable>
          {childCount > 0 && onToggleLineage ? (
            <WorkspaceFoldLine
              count={childCount}
              needingYou={props.childrenNeedingYou}
              open={childrenOpen}
              depth={depth}
              onPress={guardDragRelease(() => onToggleLineage({ row: item, view }))}
            />
          ) : null}
        </View>
      )}
    </SwipeRowActions>
  )
}, areStructurallyEqual)

const hasNonEmptyKey = (value: string): boolean => value !== ''

// Below the parent's 21 pt state lane, which starts 11 pt down, with a small gap.
const RAIL_PARENT_TOP = 11 + 21 + 6

const stylesSheet = themedStyleSheet((colors) => ({
  // Opaque on the page, so swipe actions stay hidden and the list scrolls cleanly under the bar.
  cell: { backgroundColor: colors.groupedPage },
  // The desktop's open workspace, as the card rows mark it.
  cellActive: { backgroundColor: colors.bgPanel },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.lg
  },
  pressed: { backgroundColor: colors.translucentFill },
  dimmed: { opacity: 0.6 },
  lane: {
    width: LIST_LEADING_SLOT,
    marginTop: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  text: { flex: 1, minWidth: 0, paddingTop: 11, paddingBottom: 11, gap: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 21 },
  title: {
    ...type.rowTitle,
    flexShrink: 1,
    minWidth: 0,
    fontWeight: '400',
    color: colors.textPrimary
  },
  titleUnread: { fontWeight: '600' },
  spacer: { flex: 1, minWidth: spacing.sm },
  faces: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  face: {
    width: 16,
    height: 16,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.groupedPage
  },
  faceStacked: { marginLeft: -3 },
  more: { ...type.meta, marginLeft: 4, color: colors.textMuted },
  where: { ...type.rowSubtitle, color: colors.textMuted },
  // As tall with only a time in it as with a chat's name, which may come later.
  whereLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    minWidth: 0,
    minHeight: type.rowSubtitle.lineHeight
  },
  sessionFill: { flex: 1, minWidth: 0 },
  // Cap prompt when where/health share Line 2 so project/computer remain legible.
  sessionCapped: { flexShrink: 1, minWidth: 0, maxWidth: '55%' },
  whereRest: { flexShrink: 1, minWidth: 0 },
  // Takes what the time leaves, so a long trouble word can't push the time out.
  trouble: { flex: 1, flexDirection: 'row', alignItems: 'baseline', minWidth: 0 },
  // The names before a host's trouble word truncate first, then the word itself.
  health: { flexShrink: 0, maxWidth: '100%', color: colors.statusAmber },
  healthAfterName: { maxWidth: '80%' },
  when: { marginLeft: 'auto', paddingLeft: spacing.sm, flexShrink: 0 },
  whenText: { ...type.meta, color: colors.textMuted },
  // Brand colour, toned down so a column of marks doesn't shout.
  toned: { opacity: 0.55 }
}))
