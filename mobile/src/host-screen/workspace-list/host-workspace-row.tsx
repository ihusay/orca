import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import {
  MobileAgentHostContext,
  mobileAgentHostKey,
  useMobileAgentHostScope
} from '../../agents/mobile-agent-host-context'
import { foldHoldMs, FoldRow } from '../../components/list/section-fold'
import { LineageRail } from '../../home/list-style/LineageRail'
import { SimpleSessionRow } from '../../home/list-style/SimpleSessionRow'
import { WorkspaceFoldLine } from '../../home/list-style/WorkspaceFoldLine'
import { useNothingBeside } from '../../navigation/open-beside'
import { useSharedNowSnapshot } from '../../hooks/use-now'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import {
  isDisclosureOpen,
  toggleDisclosure
} from '../../worktree/agent-lineage/agent-child-disclosure'
import {
  mainSessionsInTabOrder,
  subagentsBadge,
  workspaceMainSessions,
  type MainSession,
  type SessionSubagent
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
import { HostWorkspaceHeader, type HostRowGround } from './host-workspace-header'

type Props = {
  item: Worktree
  /** The paired computer, on a list that mixes them. */
  computerId?: string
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
  ground: HostRowGround
  showsTime?: boolean
  sessionsOpen: boolean
  /** The row without closing sessions and with marks just set. */
  drawnRow: (item: Worktree) => Worktree
  reduced: boolean
  /** The finger has stayed on the title row, a moment before its tap ends. */
  onPressIn?: (item: Worktree) => void
  /** A session's tap, or that of a workspace with none. */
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

/** A workspace on Home or its computer's page: its title row, its sessions while open, then its child workspaces' fold. */
export const HostWorkspaceRow = memo(function HostWorkspaceRow(props: Props) {
  const { view, sessionsOpen, statusLive, drawnRow, onPress, onToggleLineage } = props
  const colors = useMobileColors()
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
  const lastDrawn = useRef({ order: drawnOrder, sessionsOpen })
  useLayoutEffect(() => {
    const before = lastDrawn.current
    lastDrawn.current = { order: drawnOrder, sessionsOpen }
    // A workspace left open gets its sessions with the first live read, which pushes down what is under it.
    if (before.sessionsOpen && sessionsOpen && before.order !== drawnOrder) {
      onRowsMoved()
    }
  }, [drawnOrder, onRowsMoved, sessionsOpen])
  const phase = useSessionsFoldPhase(open, props.reduced)
  const depth = Math.min(Math.max(0, view.lineageDepth ?? 0), 2)
  const childCount = view.lineageChildCount ?? 0
  const childrenOpen = childCount > 0 && onToggleLineage !== undefined && !view.lineageCollapsed
  // Its siblings' line runs on past everything it holds.
  const siblingLine = depth > 0 && !props.lastChild ? [depth] : []
  const press = useCallback((row: Worktree) => onPress(row), [onPress])
  const contextHost = useMobileAgentHostScope()
  const agentHost = mobileAgentHostKey(
    props.computerId ?? contextHost,
    view.hostContextHostId ?? props.item.hostId
  )
  const active = useNothingBeside() && item.isActive === true
  return (
    <MobileAgentHostContext.Provider value={agentHost}>
      <HostWorkspaceHeader
        item={item}
        computerId={props.computerId}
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
        ground={props.ground}
        showsTime={props.showsTime}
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
        <View style={{ backgroundColor: active ? colors.bgPanel : colors[props.ground] }}>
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
            style={CHILDREN_FOLD}
          />
        </View>
      ) : null}
    </MobileAgentHostContext.Provider>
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
  const { justMoved, onRowsMoved } = row
  // Null while closed, as for the sessions: its sub-agents coming or going then move nothing.
  const drawnSubagents = disclosed ? subagents.map(subagentKey).join('\n') : null
  const lastSubagents = useRef(drawnSubagents)
  useLayoutEffect(() => {
    const before = lastSubagents.current
    lastSubagents.current = drawnSubagents
    if (before !== null && drawnSubagents !== null && before !== drawnSubagents) {
      onRowsMoved()
    }
  }, [drawnSubagents, onRowsMoved])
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
  const active = useNothingBeside() && item.isActive === true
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
    computerId: row.computerId,
    dimmed: row.view.dimmed,
    isReadOnly: row.isReadOnly,
    ground: row.ground,
    statusLive: row.statusLive,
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
                key={subagentKey(subagent)}
                agent={subagent.row}
                depth={depth + 1}
                last={index === subagents.length - 1}
                passing={passing}
              />
            ) : (
              <HostEmbeddedAgentRow
                key={subagentKey(subagent)}
                childRow={subagent.childRow}
                depth={depth + 1}
                last={index === subagents.length - 1}
                passing={passing}
                active={active}
                ground={row.ground}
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

const subagentKey = (subagent: SessionSubagent): string =>
  subagent.kind === 'pane'
    ? sessionRowKey(subagent.row)
    : `${subagent.parent.paneKey} ${subagent.childRow.id}`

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

const CHILDREN_FOLD = { marginTop: -6 }
