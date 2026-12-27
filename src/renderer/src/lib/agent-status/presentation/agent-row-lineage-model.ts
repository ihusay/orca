import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import {
  buildAgentRowTree,
  type AgentRowLineageTree
} from '#shared/agent-status/presentation/agent-row-lineage-tree'

/** Minimal lineage input for real dashboard rows and synthetic thread-list rows. */
export type AgentLineageSourceRow = {
  paneKey: string
  entry: Pick<AgentStatusEntry, 'terminalHandle' | 'orchestration'>
}

function buildPaneKeyByTerminalHandle<T extends AgentLineageSourceRow>(
  rows: readonly T[]
): Map<string, string> {
  const paneKeyByTerminalHandle = new Map<string, string>()
  for (const row of rows) {
    if (row.entry.terminalHandle && !paneKeyByTerminalHandle.has(row.entry.terminalHandle)) {
      paneKeyByTerminalHandle.set(row.entry.terminalHandle, row.paneKey)
    }
  }
  return paneKeyByTerminalHandle
}

export function resolveAgentRowParentPaneKey<T extends AgentLineageSourceRow>(
  row: T,
  rowsByPaneKey: ReadonlyMap<string, T>,
  paneKeyByTerminalHandle: ReadonlyMap<string, string>
): string | undefined {
  const liveParentPaneKey = row.entry.orchestration?.parentPaneKey
  const explicitParentPaneKey =
    liveParentPaneKey && rowsByPaneKey.has(liveParentPaneKey)
      ? liveParentPaneKey
      : row.entry.orchestration?.restoredParentPaneKey
  if (
    explicitParentPaneKey &&
    explicitParentPaneKey !== row.paneKey &&
    rowsByPaneKey.has(explicitParentPaneKey)
  ) {
    return explicitParentPaneKey
  }

  const parentTerminalHandles = [
    row.entry.orchestration?.parentTerminalHandle,
    row.entry.orchestration?.coordinatorHandle
  ]
  for (const parentTerminalHandle of parentTerminalHandles) {
    const parentPaneKey = parentTerminalHandle
      ? paneKeyByTerminalHandle.get(parentTerminalHandle)
      : undefined
    if (parentPaneKey && parentPaneKey !== row.paneKey && rowsByPaneKey.has(parentPaneKey)) {
      return parentPaneKey
    }
  }

  return undefined
}

export function buildAgentRowLineageTree<T extends AgentLineageSourceRow>(
  rows: readonly T[]
): AgentRowLineageTree<T> {
  const paneKeyByTerminalHandle = buildPaneKeyByTerminalHandle(rows)
  return buildAgentRowTree(rows, (row, rowsByPaneKey) =>
    resolveAgentRowParentPaneKey(row, rowsByPaneKey, paneKeyByTerminalHandle)
  )
}
