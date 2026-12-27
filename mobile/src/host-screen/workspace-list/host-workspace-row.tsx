import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import { foldHoldMs, FoldRow } from '../../components/list/section-fold'
import { LineageRail } from '../../home/list-style/LineageRail'
import { SimpleSessionRow } from '../../home/list-style/SimpleSessionRow'
import { WorkspaceFoldLine } from '../../home/list-style/WorkspaceFoldLine'
import { useSharedNowSnapshot } from '../../hooks/use-now'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import {
  isDisclosureOpen,
  toggleDisclosure
} from '../../worktree/agent-lineage/agent-child-disclosure'
import {
  mainSessionsInTabOrder,
  subagentsBadge,
  workspaceMainSessions,
  type MainSession
} from '../../worktree/agent-lineage/workspace-main-sessions'
import { areStructurallyEqual } from '../../worktree/catalog/structural-equality'
import { sessionsByRecency } from '../../worktree/row-presentation/simple-row-chat-lines'
import {
  sessionRowKey,
  sessionStateDecays,
  sessionUnread
} from '../../worktree/row-presentation/simple-session-row-state'
import type {
  WorkspaceListItem,
  Worktree,
  WorktreeRowView
} from '../../worktree/workspace-list/workspace-list-types'
import { HostEmbeddedAgentRow } from './host-embedded-agent-row'
import { HostWorkspaceHeader } from './host-workspace-header'

type Props = {
  item: Worktree
  view: WorktreeRowView
  /** Null until a live read says. */
  status: WorktreeStatus | null
  statusLive: boolean
  hideProject: boolean
  repoColor?: string
  childrenNeedingYou: number
  /** The last row under its parent: its lineage line fades out. */
  lastChild: boolean
  isReadOnly?: boolean
  unsavedName?: string
  sessionsOpen: boolean
  /** The row without closing sessions and with marks just set. */
  drawnRow: (item: Worktree) => Worktree
  reduced: boolean
  /** The finger has stayed on the title row, a moment before its tap ends. */
  onPressIn?: (item: Worktree) => void
  onPress: (item: Worktree, paneKey?: string) => void
  onLongPress?: (item: Worktree) => void
  onToggleLineage?: (item: WorkspaceListItem) => void
  onToggleSessions: (item: Worktree) => void
  onSessionLongPress?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
  onSessionMore?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
  onCloseSession?: (item: Worktree, agent: RuntimeWorktreeAgentRow) => void
  onSetSessionRead?: (item: Worktree, agent: RuntimeWorktreeAgentRow, read: boolean) => void
  /** Its sessions changed places, so a tap already on its way may miss. */
  onRowsMoved: () => void
  justMoved: () => boolean
}

/** A workspace on its computer's page: its title row, its sessions while open, then its child workspaces' fold. */
export const HostWorkspaceRow = memo(function HostWorkspaceRow(props: Props) {
  const { view, sessionsOpen, statusLive, drawnRow, onPress, onToggleLineage } = props
  const styles = useThemedStyles(stylesSheet)
  const item = useMemo(() => drawnRow(props.item), [drawnRow, props.item])
  const sessions = useMemo(() => {
    const recent = workspaceMainSessions(sessionsByRecency(item.agents), statusLive)
    return item.agentsHaveTabOrder ? mainSessionsInTabOrder(recent) : recent
  }, [item.agents, item.agentsHaveTabOrder, statusLive])
  const order = sessions.map(({ row }) => sessionRowKey(row)).join('\n')
  const { onRowsMoved } = props
  const open = sessionsOpen && sessions.length > 0
  // Null while closed: rows nobody sees move nothing, and folding is the user's own doing.
  const drawnOrder = open ? order : null
  const lastDrawnOrder = useRef(drawnOrder)
  useLayoutEffect(() => {
    const before = lastDrawnOrder.current
    lastDrawnOrder.current = drawnOrder
    if (before !== null && drawnOrder !== null && before !== drawnOrder) {
      onRowsMoved()
    }
  }, [drawnOrder, onRowsMoved])
  const phase = useSessionsFoldPhase(open, props.reduced)
  const depth = Math.min(Math.max(0, view.lineageDepth ?? 0), 2)
  const childCount = view.lineageChildCount ?? 0
  const childrenOpen = childCount > 0 && onToggleLineage !== undefined && !view.lineageCollapsed
  // Its siblings' line runs on past everything it holds.
  const siblingLine = depth > 0 && !props.lastChild ? [depth] : []
  const press = useCallback((row: Worktree) => onPress(row), [onPress])
  return (
    <>
      <HostWorkspaceHeader
        item={item}
        view={view}
        status={props.status}
        sessions={sessions}
        open={open}
        depth={depth}
        lastChild={props.lastChild}
        holdsRows={childrenOpen && !phase}
        hideProject={props.hideProject}
        repoColor={props.repoColor}
        isReadOnly={props.isReadOnly}
        unsavedName={props.unsavedName}
        settling={item.agents?.length !== props.item.agents?.length}
        onPressIn={props.onPressIn}
        onPress={press}
        onLongPress={props.onLongPress}
        onToggleSessions={props.onToggleSessions}
      />
      {phase ? (
        <FoldRow phase={phase} reduced={props.reduced}>
          {sessions.map((session) => (
            <HostSession
              key={sessionRowKey(session.row)}
              session={session}
              row={props}
              item={item}
              depth={depth}
              passing={siblingLine}
            />
          ))}
        </FoldRow>
      ) : null}
      {childCount > 0 && onToggleLineage ? (
        <View style={[styles.cell, item.isActive && styles.cellActive]}>
          {siblingLine.map((line) => (
            <LineageRail key={line} depth={line} fades={false} />
          ))}
          {childrenOpen ? <LineageRail depth={depth + 1} fades={false} /> : null}
          <WorkspaceFoldLine
            count={childCount}
            needingYou={props.childrenNeedingYou}
            open={childrenOpen}
            depth={depth}
            onPress={() => onToggleLineage({ row: props.item, view })}
            style={styles.childrenFold}
          />
        </View>
      ) : null}
    </>
  )
}, areStructurallyEqual)

/** One session and, while "+n" is open, the sub-agents under it. */
function HostSession({
  session,
  row,
  item,
  depth,
  passing
}: {
  session: MainSession
  row: Props
  item: Worktree
  depth: number
  passing: readonly number[]
}) {
  const { row: agent, subagents } = session
  const [disclosed, setDisclosed] = useState(() => isDisclosureOpen(disclosureKey(agent.paneKey)))
  const { justMoved } = row
  const toggle = useCallback(
    (paneKey: string) => {
      if (!justMoved()) {
        toggleDisclosure(disclosureKey(paneKey))
        setDisclosed(isDisclosureOpen(disclosureKey(paneKey)))
      }
    },
    [justMoved]
  )
  const open = subagents.length > 0 && disclosed
  // What the closed "+n" hides that wants a look; its running sub-agents don't.
  const hidden = useSharedNowSnapshot(
    60_000,
    useCallback(
      (now: number) => {
        const badge = subagentsBadge(session, (pane) => sessionUnread(item, pane), now)
        return badge === 'working' || badge === 'monitoring' ? null : badge
      },
      [session, item]
    ),
    subagents.some((subagent) => subagent.kind === 'pane' && sessionStateDecays(subagent.row))
  )
  const shared = {
    item,
    dimmed: row.view.dimmed,
    isReadOnly: row.isReadOnly,
    onPress: row.onPress,
    onLongPress: row.onSessionLongPress,
    onMore: row.onSessionMore,
    onClose: row.onCloseSession,
    onSetRead: row.onSetSessionRead
  }
  return (
    <>
      <SimpleSessionRow
        {...shared}
        agent={agent}
        depth={depth}
        passing={passing}
        subagentCount={subagents.length}
        subagentsOpen={open}
        subagentsBadge={open ? null : hidden}
        onToggleSubagents={toggle}
      />
      {open
        ? subagents.map((subagent, index) =>
            subagent.kind === 'pane' ? (
              <SimpleSessionRow
                {...shared}
                key={sessionRowKey(subagent.row)}
                agent={subagent.row}
                depth={depth + 1}
                last={index === subagents.length - 1}
                passing={passing}
              />
            ) : (
              <HostEmbeddedAgentRow
                key={`${subagent.parent.paneKey} ${subagent.childRow.id}`}
                childRow={subagent.childRow}
                depth={depth + 1}
                last={index === subagents.length - 1}
                passing={passing}
                active={item.isActive === true}
                dimmed={row.view.dimmed}
                disabled={row.isReadOnly}
                onPress={() => row.onPress(item, subagent.parent.paneKey)}
              />
            )
          )
        : null}
    </>
  )
}

const disclosureKey = (paneKey: string): string => `host-session:${paneKey}`

/** Moving from the toggle until the fold settles; a workspace already open when listed doesn't move. Null draws nothing. */
function useSessionsFoldPhase(
  open: boolean,
  reduced: boolean
): 'shown' | 'folding' | 'unfolding' | null {
  const [lastOpen, setLastOpen] = useState(open)
  const [moving, setMoving] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    setMoving(true)
  }
  useEffect(() => {
    if (!moving) {
      return
    }
    const timer = setTimeout(() => setMoving(false), foldHoldMs(reduced))
    return () => clearTimeout(timer)
  }, [open, moving, reduced])
  return open ? (moving ? 'unfolding' : 'shown') : moving ? 'folding' : null
}

const stylesSheet = themedStyleSheet((colors) => ({
  cell: { backgroundColor: colors.bgBase },
  cellActive: { backgroundColor: colors.bgPanel },
  childrenFold: { marginTop: -6 }
}))
