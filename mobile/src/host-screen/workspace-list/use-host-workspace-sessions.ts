import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import {
  isSessionsOpenKey,
  workspaceSessionsOpenKey
} from '../../worktree/row-presentation/simple-session-row-state'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { useMovedRowsGuard } from './use-moved-rows-guard'
import type { HostScreenController } from '../use-host-screen-controller'

/** Which workspaces list all of their sessions, and the callbacks their rows keep across polls. */
export function useHostWorkspaceSessions(controller: HostScreenController) {
  const { toggleCollapsed } = controller.settings
  const { collapsedGroups } = controller.state.view
  const { requestSessionClose, withoutClosingSessions } = controller.sessionClose
  const { withPendingMarks } = controller.sessionMarks
  const openSessions = useMemo(
    () => new Set(collapsedGroups.filter(isSessionsOpenKey)),
    [collapsedGroups]
  )
  // Apart from the child workspaces' fold: opening one never moves the other.
  const toggleSessions = useCallback(
    (row: Worktree) => toggleCollapsed(workspaceSessionsOpenKey(row)),
    [toggleCollapsed]
  )
  const { rowsMoved, justMoved } = useMovedRowsGuard()
  // The write changes identity with the connection; rows keep one callback.
  const requestClose = useRef(requestSessionClose)
  useEffect(() => {
    requestClose.current = requestSessionClose
  }, [requestSessionClose])
  const closeSession = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) => {
      if (!justMoved()) {
        rowsMoved()
        requestClose.current(row, agent)
      }
    },
    [justMoved, rowsMoved]
  )
  const drawnRow = useCallback(
    (row: Worktree) => withPendingMarks(withoutClosingSessions(row)),
    [withPendingMarks, withoutClosingSessions]
  )
  return { openSessions, toggleSessions, closeSession, drawnRow, rowsMoved, justMoved }
}
