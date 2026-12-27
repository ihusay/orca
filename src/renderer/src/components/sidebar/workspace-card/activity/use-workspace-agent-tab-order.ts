import { useMemo } from 'react'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { homeBotLookupFor } from '@/lib/workspace/tabs/order/bot-home-tab-order'
import { useHostlessChatsAreLocal, useWorkspaceAgents } from '@/lib/bots/workspaces/bot-workspace'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import { useWorktreeAgentRows } from './useWorktreeAgentRows'
import {
  agentRowsInTabOrder,
  createAgentTabOrderSelector,
  rootKeysInTabOrder,
  type AgentTabOrder
} from './workspace-agent-tab-order'

function useWorkspaceAgentTabOrder(worktreeId: string): AgentTabOrder {
  const bots = useWorkspaceAgents(worktreeId)
  const hostlessLocal = useHostlessChatsAreLocal(bots, worktreeId)
  const select = useMemo(
    () =>
      createAgentTabOrderSelector(
        worktreeId,
        homeBotLookupFor(bots, worktreeId, () => hostlessLocal)
      ),
    [worktreeId, bots, hostlessLocal]
  )
  return useAppStoreFields(
    [
      'groupsByWorktree',
      'layoutByWorktree',
      'unifiedTabsByWorktree',
      'terminalLayoutsByTabId',
      'tabBarOrderByWorktree',
      'tabsByWorktree'
    ],
    select
  )
}

/** A workspace's agents without a parent, in its tab bar's order. */
export function useRootKeysInTabOrder(
  worktreeId: string,
  rootKeys: readonly string[]
): readonly string[] {
  const order = useWorkspaceAgentTabOrder(worktreeId)
  return useMemo(() => rootKeysInTabOrder(rootKeys, order), [rootKeys, order])
}

/** `useWorktreeAgentRows` in the workspace's tab bar order. */
export function useWorktreeAgentRowsInTabOrder(
  worktreeId: string,
  active = true,
  hostId?: ExecutionHostId
): DashboardAgentRow[] {
  const rows = useWorktreeAgentRows(worktreeId, active, hostId)
  const order = useWorkspaceAgentTabOrder(worktreeId)
  return useMemo(() => agentRowsInTabOrder(rows, order), [rows, order])
}
