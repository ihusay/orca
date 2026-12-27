import type { AgentChildRowModel } from '#shared/agent-status/presentation/agent-child-row-model'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import {
  compareSessionPlaces,
  type SessionPlace
} from '#shared/workspace-layout/tab-groups/workspace-tab-order'
import { flattenAgentRowLineage, type AgentRowNode } from './agent-row-lineage'
import { worktreeAgentChildRows } from './worktree-agent-child-rows'

/** A sub-agent with a pane of its own, or one living inside `parent`'s conversation. */
export type SessionSubagent =
  | { kind: 'pane'; row: RuntimeWorktreeAgentRow }
  | { kind: 'embedded'; parent: RuntimeWorktreeAgentRow; childRow: AgentChildRowModel }

export type MainSession = {
  row: RuntimeWorktreeAgentRow
  /** Every level under it, each parent before its own. */
  subagents: SessionSubagent[]
}

/** A workspace's main sessions in the rows' order; a sub-agent whose parent works elsewhere is one here. */
export function workspaceMainSessions(
  agents: readonly RuntimeWorktreeAgentRow[],
  live: boolean
): MainSession[] {
  const subagentsOf = (node: AgentRowNode): SessionSubagent[] => [
    ...worktreeAgentChildRows(node.row, live).map((childRow): SessionSubagent => ({
      kind: 'embedded',
      parent: node.row,
      childRow
    })),
    ...node.children.flatMap((child): SessionSubagent[] => [
      { kind: 'pane', row: child.row },
      ...subagentsOf(child)
    ])
  ]
  return flattenAgentRowLineage(agents)
    .filter((node) => node.depth === 0)
    .map((node) => ({ row: node.row, subagents: subagentsOf(node) }))
}

/** Sessions as the workspace's tab bar shows them, then those with no open tab, oldest first. */
export function mainSessionsInTabOrder(sessions: readonly MainSession[]): MainSession[] {
  const placeOf = ({ row }: MainSession): SessionPlace => ({
    paneKey: row.paneKey,
    order: row.tab?.order,
    createdAt: row.sessionCreatedAt
  })
  return [...sessions].sort((a, b) => compareSessionPlaces(placeOf(a), placeOf(b)))
}
