import { ChevronDown, ChevronRight, Ellipsis } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { Pressable, Text, useWindowDimensions, View } from 'react-native'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import { AgentSpinner } from '../../agents/presentation/AgentSpinner'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import { LINEAGE_STEP, LineageRail } from '../../home/list-style/LineageRail'
import { RowMoreButton } from '../../home/list-style/RowMoreButton'
import type { Translate } from '../../i18n/mobile-i18n'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { triggerMediumImpact } from '../../platform/haptics/haptics'
import { spokenPullRequest } from '../../source-control/review/pull-request/checks/pr-checks-presentation'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import type { MainSession } from '../../worktree/agent-lineage/workspace-main-sessions'
import { sessionRowKey } from '../../worktree/row-presentation/simple-session-row-state'
import { RowPullRequest } from '../../worktree/row-presentation/RowPullRequest'
import { WorktreePill } from '../../worktree/row-presentation/WorktreePill'
import { WorktreeUnsavedName } from '../../worktree/row-presentation/WorktreeUnsavedName'
import type { Worktree, WorktreeRowView } from '../../worktree/workspace-list/workspace-list-types'
import { isWorktreeActive } from '../../worktree/workspace-list/workspace-row-filtering'

const MAX_ICONS = 7
const ICON_SIZE = 16
const ICON_GAP = 7
// What the workspace's name keeps before its agents' icons take any width.
const NAME_MIN_WIDTH = 72
const PR_WIDTH = 48
const TOGGLE_WIDTH = 140

/** A workspace's title row on its computer's page: name and, while closed, an icon per session; "n sessions" opens them. */
export function HostWorkspaceHeader(props: {
  item: Worktree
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
  const name = item.displayName.trim() || item.repo.trim()
  const where = [props.hideProject ? null : item.repo, view.hostContextLabel]
    .filter(Boolean)
    .join(' · ')
  const health = view.hostContextHealthLabel
  const sessionLabel =
    sessions.length === 1
      ? t('homeWorkspaces.simple.sessions_one', '{{count}} session', { count: 1 })
      : t('homeWorkspaces.simple.sessions_other', '{{count}} sessions', { count: sessions.length })
  const spoken = [
    name,
    item.unread && !settling
      ? t('agents.list.unread', 'Unread')
      : null,
    sessions.length === 0 && !settling ? emptyWorkspaceState(item, props.status, t) : null,
    item.linkedPR ? spokenPullRequest(item.linkedPR, t) : null,
    where,
    health
  ]
    .filter(Boolean)
    .join(', ')
  const iconRoom = width - NAME_MIN_WIDTH - (item.linkedPR ? PR_WIDTH : 0)
  const maxIcons = Math.min(MAX_ICONS, Math.floor(iconRoom / (ICON_SIZE + ICON_GAP)))
  const ground = item.isActive ? colors.bgPanel : colors.bgBase
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <View style={[styles.cell, { backgroundColor: ground }]}>
      {depth > 0 ? <LineageRail depth={depth} fades={props.lastChild} /> : null}
      {props.holdsRows ? (
        <LineageRail depth={depth + 1} fades={false} top={RAIL_UNDER_NAME_TOP} />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={spoken}
        disabled={props.isReadOnly}
        onPressIn={() => props.onPressIn?.(item)}
        onPress={() => props.onPress(item)}
        onLongPress={
          onLongPress
            ? () => {
                triggerMediumImpact()
                onLongPress(item)
              }
            : undefined
        }
        delayLongPress={400}
        style={({ pressed }) => [
          styles.open,
          { paddingLeft: spacing.lg + depth * LINEAGE_STEP },
          view.dimmed && styles.dimmed,
          pressed && styles.pressed
        ]}
      >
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
              workingMode={item.workingMode}
              sleeping={props.status !== null && !isWorktreeActive(item)}
            />
          ) : open ? null : (
            <SessionIcons sessions={sessions} max={maxIcons} />
          )}
        </View>
        {where || health ? (
          <Text style={styles.where} numberOfLines={1}>
            {where}
            {health ? <Text style={styles.health}>{where ? ` · ${health}` : health}</Text> : null}
          </Text>
        ) : null}
        {props.unsavedName ? <WorktreeUnsavedName name={props.unsavedName} /> : null}
      </Pressable>
      {onLongPress && !props.isReadOnly ? (
        <RowMoreButton subject={name} onPress={() => onLongPress(item)} />
      ) : null}
      {sessions.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={sessionLabel}
          onPress={() => props.onToggleSessions(item)}
          style={({ pressed }) => [
            styles.toggle,
            view.dimmed && styles.dimmed,
            pressed && styles.togglePressed
          ]}
        >
          <Text style={styles.count} numberOfLines={1}>
            {sessionLabel}
          </Text>
          <Chevron size={14} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  )
}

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
  max
}: {
  sessions: readonly MainSession[]
  max: number
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  // The "⋯" takes an icon's place once they don't all fit.
  const shown = sessions.length <= max ? sessions.length : Math.max(0, max - 1)
  const hidden = sessions.length - shown
  return (
    <View style={styles.icons}>
      {sessions.slice(0, shown).map(({ row }) => (
        <MobileAgentIcon key={sessionRowKey(row)} agentId={row.agentType ?? ''} size={ICON_SIZE} />
      ))}
      {hidden > 0 ? <Ellipsis size={ICON_SIZE} color={colors.textMuted} /> : null}
    </View>
  )
}

// Just under the name, which sits in the middle of a 44 pt row.
const RAIL_UNDER_NAME_TOP = 34

const stylesSheet = themedStyleSheet((colors) => ({
  cell: { flexDirection: 'row', alignItems: 'stretch' },
  open: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', paddingVertical: 8 },
  pressed: { backgroundColor: colors.translucentFill },
  dimmed: { opacity: 0.6 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 21 },
  icons: { flexDirection: 'row', alignItems: 'center', gap: ICON_GAP, flexShrink: 0 },
  where: { ...type.rowSubtitle, color: colors.textMuted },
  health: { color: colors.statusAmber },
  toggle: {
    minHeight: 44,
    minWidth: 44,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingLeft: spacing.md,
    paddingRight: spacing.lg
  },
  togglePressed: { opacity: 0.6 },
  count: { ...type.rowSubtitle, color: colors.textMuted }
}))
