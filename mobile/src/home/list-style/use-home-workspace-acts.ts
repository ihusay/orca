import { useMemo } from 'react'
import { useMovedRowsGuard } from '../../host-screen/workspace-list/use-moved-rows-guard'
import { workspaceSessionsOpenKey } from '../../worktree/row-presentation/simple-session-row-state'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

/** Two computers may list the same workspace, each open or closed on its own. */
export const homeSessionsOpenKey = (row: Worktree, computer: string | undefined): string =>
  `${workspaceSessionsOpenKey(row)}\u0000${computer ?? ''}`

/** What each computer's rows do. A row keeps its first object across polls, which can't be looked up, so its
 *  acts already know the computer; they keep their identity, so a poll redraws no row. */
export function useHomeWorkspaceActs(props: {
  /** Every row, as a folding section has already let go of those still moving. */
  allRows: readonly Worktree[]
  computerOf: (row: Worktree) => string | undefined
  onOpen: (row: Worktree, computerId?: string, paneKey?: string) => void
  onOpenMenu: (row: Worktree, computerId?: string) => void
  onToggleCollapsed: (key: string) => void
}) {
  const { allRows, computerOf, onOpen, onOpenMenu, onToggleCollapsed } = props
  const { rowsMoved, justMoved } = useMovedRowsGuard()
  const computers = useMemo(
    () => [...new Set(allRows.map((row) => computerOf(row) ?? ''))].sort().join('\n'),
    [allRows, computerOf]
  )
  const actsByComputer = useMemo(
    () =>
      new Map(
        computers.split('\n').map((id) => {
          const computer = id || undefined
          return [
            id,
            {
              open: (row: Worktree, paneKey?: string) => {
                if (!justMoved()) {
                  onOpen(row, computer, paneKey)
                }
              },
              openMenu: (row: Worktree) => onOpenMenu(row, computer),
              toggleSessions: (row: Worktree) =>
                onToggleCollapsed(homeSessionsOpenKey(row, computer))
            }
          ]
        })
      ),
    [computers, justMoved, onOpen, onOpenMenu, onToggleCollapsed]
  )
  return { actsByComputer, rowsMoved, justMoved }
}
