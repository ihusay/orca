import { worktreeUsageLimited } from '../../worktree/agent-lineage/worktree-usage-limited'
import { ChevronDown, ChevronRight, Ellipsis } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'
import {
  moreUrgentAgentMarkBadge,
  type AgentMarkBadge
} from '#shared/agent-status/presentation/agent-mark-badge'
import { agentTurnHitUsageLimit } from '#shared/agent-status/lifecycle/agent-turn-usage-limit'
import { unreadTone } from '#shared/agent-status/presentation/unread-tone'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import { AgentAgedPressable, AgentRelativeTime } from '../../agents/presentation/AgentRelativeTime'
import { AgentBadgedIcon } from '../../agents/presentation/AgentBadgedIcon'
import { AgentSpinner } from '../../agents/presentation/AgentSpinner'
import { UnreadDot } from '../../agents/presentation/UnreadDot'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import { LitRow } from '../../components/list/LitRow'
import { LINEAGE_STEP, LineageRail } from '../../home/list-style/LineageRail'
import { RowMoreButton } from '../../home/list-style/RowMoreButton'
import { useSharedNowSnapshot } from '../../hooks/use-now'
import type { Translate } from '../../i18n/mobile-i18n'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useIsBeside, useNothingBeside } from '../../navigation/open-beside'
import { triggerMediumImpact } from '../../platform/haptics/haptics'
import { spokenPullRequest } from '../../source-control/review/pull-request/checks/pr-checks-presentation'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import {
  mainSessionBadge,
  type MainSession
} from '../../worktree/agent-lineage/workspace-main-sessions'
import {
  sessionDotState,
  sessionRowKey,
  sessionStateDecays,
  sessionUnread
} from '../../worktree/row-presentation/simple-session-row-state'
import { RowPullRequest } from '../../worktree/row-presentation/RowPullRequest'
import { WorktreePill } from '../../worktree/row-presentation/WorktreePill'
import { WorktreeUnsavedName } from '../../worktree/row-presentation/WorktreeUnsavedName'
import { workspaceActivityAt } from '../../worktree/workspace-list/workspace-activity'
import type { Worktree, WorktreeRowView } from '../../worktree/workspace-list/workspace-list-types'
import { isWorktreeActive } from '../../worktree/workspace-list/workspace-row-filtering'

const MAX_ICONS = 7
const ICON_SIZE = 16
const ICON_GAP = 7
// What the workspace's name keeps before its agents' icons take any width.
const NAME_MIN_WIDTH = 72
const PR_WIDTH = 48
// On the web a one-line text drops a plain leading space.
const SEPARATOR = '\u00a0· '
const TOGGLE_WIDTH = 140

/** The page's own background, which rows are drawn on. */
export type HostRowGround = 'bgBase' | 'groupedPage'

/** A workspace's title row: name and, while closed, an icon per session. A tap shows or hides its sessions, or opens a workspace with none. */
export function HostWorkspaceHeader(props: {
  item: Worktree
  /** The paired computer, on a list that mixes them. */
  computerId?: string
  view: WorktreeRowView
  status: WorktreeStatus | null
  sessions: readonly MainSession[]
  open: boolean
  depth: number
  lastChild: boolean
  /** Its child workspaces come right under it: their line starts under the name. */
  holdsRows: boolean
  hideProject: boolean
  repoColor?: string
  isReadOnly?: boolean
  unsavedName?: string
  ground: HostRowGround
  /** Says when the workspace last changed. */
  showsTime?: boolean
  /** One of its sessions was just closed: the host's own status and unread still count it. */
  settling: boolean
  onPressIn?: (item: Worktree) => void
  onPress: (item: Worktree) => void
  onLongPress?: (item: Worktree) => void
  onToggleSessions: (item: Worktree) => void
}) {
  const { item, view, sessions, open, depth, settling, onLongPress } = props
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const { width: windowWidth } = useWindowDimensions()
  const [measuredWidth, setWidth] = useState<number | null>(null)
  // Until measured, about what the toggle leaves, so icons don't appear only to fold away.
  const width = measuredWidth ?? windowWidth - TOGGLE_WIDTH - depth * LINEAGE_STEP
  const { badges, marksUnread } = useSessionBadges(item, sessions)
  const name = item.displayName.trim() || item.repo.trim()
  const where = [props.hideProject ? null : item.repo, view.hostContextLabel]
    .filter(Boolean)
    .join(' · ')
  const health = view.hostContextHealthLabel
  const at = props.showsTime ? workspaceActivityAt(item) : null
  const expands = sessions.length > 0
  // The workspace's own flag, when no session's mark already says it.
  const ownUnread = item.unread && !settling && !marksUnread
  // With no sessions, a quiet workspace's own dot turns blue instead.
  const statusSaysUnread =
    isWorktreeActive(item) && (props.status === 'active' || props.status === 'done')
  const needingYou = badges.filter((badge) => badge === 'needs').length
  const sessionLabel =
    sessions.length === 1
      ? t('homeWorkspaces.simple.sessions_one', '{{count}} session', { count: 1 })
      : t('homeWorkspaces.simple.sessions_other', '{{count}} sessions', { count: sessions.length })
  const needYouLabel =
    needingYou === 0
      ? null
      : needingYou === 1
        ? t('agents.sections.needYouCount_one', '{{count}} needs you', { count: 1 })
        : t('agents.sections.needYouCount_other', '{{count}} need you', { count: needingYou })
  const spoken = [
    name,
    (item.unread && !settling) || badges.includes('unread')
      ? t('agents.list.unread', 'Unread')
      : null,
    sessions.length === 0 && !settling ? emptyWorkspaceState(item, props.status, t) : null,
    badges.includes('working') ? agentStateLabel('working', t) : null,
    badges.includes('monitoring') ? agentStateLabel('monitoring', t) : null,
    badges.includes('failed') ? failedLabel(sessions, badges, t) : null,
    expands ? sessionLabel : null,
    needYouLabel,
    item.linkedPR ? spokenPullRequest(item.linkedPR, t) : null,
    where,
    health
  ]
    .filter(Boolean)
    .join(', ')
  const iconRoom = width - NAME_MIN_WIDTH - (item.linkedPR ? PR_WIDTH : 0)
  const maxIcons = Math.min(MAX_ICONS, Math.floor(iconRoom / (ICON_SIZE + ICON_GAP)))
  // While its sessions show, the session's own row is lit instead.
  const beside = useIsBeside(props.computerId, item.worktreeId) && !open
  const ground = useNothingBeside() && item.isActive ? colors.bgPanel : colors[props.ground]
  const Chevron = open ? ChevronDown : ChevronRight
  const openMenu = onLongPress && !props.isReadOnly ? () => onLongPress(item) : undefined
  return (
    <View style={[styles.cell, { backgroundColor: ground }]}>
      {beside ? <LitRow /> : null}
      {depth > 0 ? <LineageRail depth={depth} fades={props.lastChild} /> : null}
      {props.holdsRows ? (
        <LineageRail depth={depth + 1} fades={false} top={RAIL_UNDER_NAME_TOP} />
      ) : null}
      <AgentAgedPressable
        accessibilityRole="button"
        accessibilityState={expands ? { expanded: open } : undefined}
        aria-current={beside || undefined}
        at={at ?? 0}
        spokenLabel={(when) => (when ? `${spoken}, ${when}` : spoken)}
        // Showing sessions changes nothing on the computer, so a read-only page still can.
        disabled={props.isReadOnly && !expands}
        onPressIn={() => {
          if (!open) {
            props.onPressIn?.(item)
          }
        }}
        onPress={() => (expands ? props.onToggleSessions(item) : props.onPress(item))}
        onLongPress={
          openMenu
            ? () => {
                triggerMediumImpact()
                openMenu()
              }
            : undefined
        }
        delayLongPress={400}
        accessibilityActions={
          openMenu
            ? [
                {
                  name: 'longpress',
                  label: t('agents.list.actions', 'Actions for {{title}}', { title: name })
                }
              ]
            : undefined
        }
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'longpress') {
            openMenu?.()
          }
        }}
        style={({ pressed }) => [
          styles.row,
          { paddingLeft: spacing.lg + depth * LINEAGE_STEP },
          view.dimmed && styles.dimmed,
          pressed && styles.pressed
        ]}
      >
        <View style={styles.text}>
          <View
            style={styles.titleLine}
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          >
            <WorktreePill
              label={name}
              repoColor={props.repoColor}
              seed={item.repo || name}
              capped={false}
            />
            {item.linkedPR ? (
              <RowPullRequest number={item.linkedPR.number} state={item.linkedPR.state ?? ''} />
            ) : null}
            {sessions.length === 0 ? (
              <AgentSpinner
                status={settling ? 'inactive' : props.status}
                finish={ownUnread ? 'unread' : undefined}
                limited={worktreeUsageLimited(item.agents)}
                workingMode={item.workingMode}
                sleeping={props.status !== null && !isWorktreeActive(item)}
              />
            ) : open ? null : (
              <SessionIcons sessions={sessions} badges={badges} max={maxIcons} ground={ground} />
            )}
            {ownUnread && (sessions.length > 0 || !statusSaysUnread) ? <UnreadDot /> : null}
          </View>
          <WhereLine
            where={where}
            at={at}
            health={health}
            kept={props.showsTime === true && item.keptLine !== undefined}
          />
          {props.unsavedName ? <WorktreeUnsavedName name={props.unsavedName} /> : null}
        </View>
        {expands ? (
          <View style={styles.toggle}>
            <Text style={styles.count} numberOfLines={1}>
              {sessionLabel}
            </Text>
            <Chevron size={14} color={colors.textMuted} />
          </View>
        ) : null}
      </AgentAgedPressable>
      {openMenu ? <RowMoreButton subject={name} onPress={openMenu} /> : null}
    </View>
  )
}

/** The grey line: where the workspace is, when it last changed and its computer's trouble. */
function WhereLine(props: {
  where: string
  at: number | null
  health: string | undefined
  /** Holds the line's height until its computer says what goes in it. */
  kept: boolean
}) {
  const { where, at, health } = props
  const styles = useThemedStyles(stylesSheet)
  if (!where && at === null && !health && !props.kept) {
    return null
  }
  return (
    <View style={styles.whereLine}>
      {where ? (
        <Text style={[styles.where, styles.whereNames]} numberOfLines={1}>
          {where}
        </Text>
      ) : null}
      {at !== null ? (
        <Text style={[styles.where, styles.whereFixed]} numberOfLines={1}>
          {where ? SEPARATOR : null}
          <AgentRelativeTime at={at} />
        </Text>
      ) : null}
      {health ? (
        <Text style={[styles.where, styles.health]} numberOfLines={1}>
          {where || at !== null ? `${SEPARATOR}${health}` : health}
        </Text>
      ) : null}
    </View>
  )
}

const BADGES: readonly AgentMarkBadge[] = [
  null,
  'needs',
  'failed',
  'unread',
  'working',
  'monitoring'
]

/** Each session's badge in order, and whether one of their marks says unread; redrawn only when the clock or a row changes one. */
function useSessionBadges(
  item: Worktree,
  sessions: readonly MainSession[]
): { badges: AgentMarkBadge[]; marksUnread: boolean } {
  const select = useCallback(
    (now: number) => {
      const isUnread = (row: RuntimeWorktreeAgentRow) => sessionUnread(item, row)
      const marksUnread = sessions.some((session) =>
        panesOf(session).some((row) => isUnread(row) && unreadTone(sessionDotState(row, now)))
      )
      const badges = sessions.map((session) =>
        BADGES.indexOf(mainSessionBadge(session, isUnread, now))
      )
      return `${marksUnread ? 1 : 0}${badges.join('')}`
    },
    [item, sessions]
  )
  const decays = sessions.some((session) => panesOf(session).some(sessionStateDecays))
  const [marksUnread, ...badges] = useSharedNowSnapshot(60_000, select, decays)
  return {
    badges: badges.map((index) => BADGES[Number(index)] ?? null),
    marksUnread: marksUnread === '1'
  }
}

const panesOf = ({ row, subagents }: MainSession): RuntimeWorktreeAgentRow[] => [
  row,
  ...subagents.flatMap((subagent) => (subagent.kind === 'pane' ? [subagent.row] : []))
]

/** Whether every failure behind a session's failed badge only waits for usage to reset, however old it is. */
function sessionLimited(session: MainSession): boolean {
  const failed = panesOf(session).filter((row) => sessionDotState(row, row.updatedAt) === 'failed')
  return (
    failed.length > 0 &&
    failed.every((row) => agentTurnHitUsageLimit(row.mainAgent?.failure)) &&
    !session.subagents.some(
      (subagent) => subagent.kind === 'embedded' && subagent.childRow.displayState === 'failed'
    )
  )
}

const failuresLimited = (
  sessions: readonly MainSession[],
  badges: readonly AgentMarkBadge[]
): boolean =>
  sessions.every((session, index) => badges[index] !== 'failed' || sessionLimited(session))

const failedLabel = (
  sessions: readonly MainSession[],
  badges: readonly AgentMarkBadge[],
  t: Translate
): string =>
  failuresLimited(sessions, badges)
    ? t('agents.sections.limited', 'Limited')
    : t('agents.sections.failed', 'Failed')

/** What the mark of a workspace with no sessions says; null for a quiet one. */
function emptyWorkspaceState(
  item: Worktree,
  status: WorktreeStatus | null,
  t: Translate
): string | null {
  if (status === null) {
    return null
  }
  if (status === 'active' || status === 'inactive' || status === 'done') {
    return isWorktreeActive(item) ? null : t('components.agentSpinner.sleeping', 'Sleeping')
  }
  return agentStateLabel(
    status === 'working' && item.workingMode === 'monitoring' ? 'monitoring' : status,
    t
  )
}

function SessionIcons({
  sessions,
  badges,
  max,
  ground
}: {
  sessions: readonly MainSession[]
  badges: readonly AgentMarkBadge[]
  max: number
  ground: string
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  // The "⋯" takes an icon's place once they don't all fit.
  const shown = sessions.length <= max ? sessions.length : Math.max(0, max - 1)
  const hidden = badges.slice(shown)
  return (
    <View style={styles.icons}>
      {sessions.slice(0, shown).map((session, index) => (
        <AgentBadgedIcon
          key={sessionRowKey(session.row)}
          badge={badges[index] ?? null}
          limited={sessionLimited(session)}
          ground={ground}
        >
          <MobileAgentIcon agentId={session.row.agentType ?? ''} size={ICON_SIZE} />
        </AgentBadgedIcon>
      ))}
      {hidden.length > 0 ? (
        <AgentBadgedIcon
          badge={hidden.reduce(moreUrgentAgentMarkBadge, null)}
          limited={failuresLimited(sessions.slice(shown), hidden)}
          ground={ground}
        >
          <Ellipsis size={ICON_SIZE} color={colors.textMuted} />
        </AgentBadgedIcon>
      ) : null}
    </View>
  )
}

// Just under the name, which sits in the middle of a 44 pt row.
const RAIL_UNDER_NAME_TOP = 34

const stylesSheet = themedStyleSheet((colors) => ({
  cell: { flexDirection: 'row', alignItems: 'stretch' },
  row: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.lg
  },
  text: { flex: 1, minWidth: 0, justifyContent: 'center', paddingVertical: 8 },
  pressed: { backgroundColor: colors.translucentFill },
  dimmed: { opacity: 0.6 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 21 },
  icons: { flexDirection: 'row', alignItems: 'center', gap: ICON_GAP, flexShrink: 0 },
  // As tall before its computer says when as after.
  whereLine: {
    flexDirection: 'row',
    minWidth: 0,
    minHeight: type.rowSubtitle.lineHeight,
    overflow: 'hidden'
  },
  where: { ...type.rowSubtitle, color: colors.textMuted },
  // The names give way first, so a long one can't push out the time or the trouble.
  whereNames: { flexShrink: 1, minWidth: 0 },
  whereFixed: { flexShrink: 0 },
  health: { flexShrink: 0, maxWidth: '80%', color: colors.statusAmber },
  toggle: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingLeft: spacing.md
  },
  count: { ...type.rowSubtitle, color: colors.textMuted }
}))
