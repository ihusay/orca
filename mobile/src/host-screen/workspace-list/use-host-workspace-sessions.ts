import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import {
  isSessionsOpenKey,
  workspaceSessionsOpenKey
} from '../../worktree/row-presentation/simple-session-row-state'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import type { HostScreenController } from '../use-host-screen-controller'

// A second tap on Close lands on the session that moved into its place: it neither closes nor opens it.
const CLOSE_TAP_WINDOW_MS = 400

/** Which workspaces list all of their sessions, and the callbacks their rows keep across polls. */
export function useHostWorkspaceSessions(controller: HostScreenController) {
  const { toggleCollapsed } = controller.settings
  const { collapsedGroups } = controller.state.view
  const { requestSessionClose } = controller.sessionClose
  const openSessions = useMemo(
    () => new Set(collapsedGroups.filter(isSessionsOpenKey)),
    [collapsedGroups]
  )
  // Apart from the child workspaces' fold: opening one never moves the other.
  const toggleSessions = useCallback(
    (row: Worktree) => toggleCollapsed(workspaceSessionsOpenKey(row)),
    [toggleCollapsed]
  )
  const requestClose = useRef(requestSessionClose)
  useEffect(() => {
    requestClose.current = requestSessionClose
  }, [requestSessionClose])
  const closeTappedAt = useRef(0)
  const justTappedClose = useCallback(
    () => Date.now() - closeTappedAt.current < CLOSE_TAP_WINDOW_MS,
    []
  )
  const closeSession = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) => {
      if (!justTappedClose()) {
        closeTappedAt.current = Date.now()
        requestClose.current(row, agent)
      }
    },
    [justTappedClose]
  )
  return { openSessions, toggleSessions, closeSession, justTappedClose }
}
