import {
  hasUnsettledOrchestrationDispatch,
  type AgentStatusOrchestrationContext
} from '#shared/agent-status/contracts/agent-status-types'
import { resolveAgentRowState } from '#shared/agent-status/presentation/agent-row-decay-state'
import { crewReader } from '#shared/agent-status/presentation/worker-crew'
import { agentRowOwnDotState } from '#shared/agent-row-dot-state'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'

type Dispatches = Readonly<
  Record<string, Pick<AgentStatusOrchestrationContext, 'dispatchStatus'> | undefined>
>

/** Gives each coordinator its workers' state; they often run in other workspaces. */
export function attachWorkerCrews(
  workspaces: Iterable<readonly RuntimeWorktreeAgentRow[]>,
  dispatches: Dispatches | null | undefined,
  now: number
): void {
  const rows = new Map<string, RuntimeWorktreeAgentRow>()
  const workers = new Map<string, string[]>()
  for (const workspace of workspaces) {
    for (const row of workspace) {
      rows.set(row.paneKey, row)
      const parent = row.restoredParent ? null : row.parentPaneKey
      if (parent && parent !== row.paneKey) {
        workers.set(parent, [...(workers.get(parent) ?? []), row.paneKey])
      }
    }
  }
  const crewOf = crewReader<RuntimeWorktreeAgentRow>({
    workersOf: (key) => workers.get(key) ?? [],
    row: (key) => rows.get(key),
    statusOf: (row) =>
      agentRowOwnDotState({
        state: resolveAgentRowState(row, now, row.hasLivePty === true),
        entry: row
      }),
    settled: ({ paneKey }) => !hasUnsettledOrchestrationDispatch(dispatches?.[paneKey])
  })
  for (const key of workers.keys()) {
    const row = rows.get(key)
    const crew = row && crewOf(key)
    if (crew) {
      row.crew = crew
    }
  }
}
