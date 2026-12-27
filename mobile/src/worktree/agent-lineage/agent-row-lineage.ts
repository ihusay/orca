import {
  buildAgentRowTree,
  type AgentRowLineageTree
} from '#shared/agent-status/presentation/agent-row-lineage-tree'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'

export type AgentRowNode = {
  row: RuntimeWorktreeAgentRow
  depth: number
  children: AgentRowNode[]
}

// Desktop's tree over the server-resolved parentPaneKey; a parent listed elsewhere leaves its row a root.
export function buildAgentRowLineageTree(
  rows: readonly RuntimeWorktreeAgentRow[]
): AgentRowLineageTree<RuntimeWorktreeAgentRow> {
  return buildAgentRowTree(rows, ({ paneKey, parentPaneKey }, rowsByPaneKey) =>
    parentPaneKey && parentPaneKey !== paneKey && rowsByPaneKey.has(parentPaneKey)
      ? parentPaneKey
      : undefined
  )
}

export function flattenAgentRowLineage(rows: readonly RuntimeWorktreeAgentRow[]): AgentRowNode[] {
  const { rootRows, childrenByParentPaneKey } = buildAgentRowLineageTree(rows)
  const out: AgentRowNode[] = []
  const ancestors = new Set<string>()
  const visit = (row: RuntimeWorktreeAgentRow, depth: number): AgentRowNode | undefined => {
    if (ancestors.has(row.paneKey)) {
      return undefined
    }
    const node: AgentRowNode = { row, depth, children: [] }
    out.push(node)
    ancestors.add(row.paneKey)
    for (const child of childrenByParentPaneKey.get(row.paneKey) ?? []) {
      const childNode = visit(child, depth + 1)
      if (childNode) {
        node.children.push(childNode)
      }
    }
    ancestors.delete(row.paneKey)
    return node
  }
  for (const root of rootRows) {
    visit(root, 0)
  }
  return out
}
