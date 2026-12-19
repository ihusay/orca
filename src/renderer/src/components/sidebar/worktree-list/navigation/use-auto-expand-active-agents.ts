import { useLayoutEffect, useMemo } from 'react'
import type { Worktree } from '../../../../../../shared/worktree/types'
import {
  isActiveSidebarWorkspace,
  type ActiveSidebarWorkspace
} from '../../../../../../shared/sidebar-list/selection/active-workspace'
import { syncSelectedWorktreeAutoExpand } from '../../workspace-card/activity/worktree-card-agents-expansion-state'

export function useAutoExpandActiveAgents(
  active: ActiveSidebarWorkspace,
  renderedWorktrees: readonly Worktree[]
): void {
  const { worktreeId, hostId } = active
  const resolvedHostId = useMemo(() => {
    if (!worktreeId) {
      return undefined
    }
    const current = renderedWorktrees.find((row) => isActiveSidebarWorkspace(row, active))
    return current?.hostId ?? hostId ?? 'local'
  }, [active, hostId, renderedWorktrees, worktreeId])

  useLayoutEffect(() => {
    syncSelectedWorktreeAutoExpand(worktreeId, resolvedHostId)
  }, [resolvedHostId, worktreeId])
}
