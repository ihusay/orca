/** Agent rows nested by the parent each one names; desktop and phone resolve parents differently. */
export type AgentRowLineageTree<T extends { paneKey: string }> = {
  rootRows: T[]
  childrenByParentPaneKey: Map<string, T[]>
  childPaneKeys: Set<string>
}

/** `parentPaneKeyOf` must answer with a listed pane other than the row's own, or undefined. */
export function buildAgentRowTree<T extends { paneKey: string }>(
  rows: readonly T[],
  parentPaneKeyOf: (row: T, rowsByPaneKey: ReadonlyMap<string, T>) => string | undefined
): AgentRowLineageTree<T> {
  const rowsByPaneKey = new Map<string, T>()
  for (const row of rows) {
    if (!rowsByPaneKey.has(row.paneKey)) {
      rowsByPaneKey.set(row.paneKey, row)
    }
  }
  const childrenByParentPaneKey = new Map<string, T[]>()
  const childPaneKeys = new Set<string>()

  for (const row of rows) {
    const parentPaneKey = parentPaneKeyOf(row, rowsByPaneKey)
    if (!parentPaneKey) {
      continue
    }
    childPaneKeys.add(row.paneKey)
    const siblings = childrenByParentPaneKey.get(parentPaneKey)
    if (siblings) {
      siblings.push(row)
    } else {
      childrenByParentPaneKey.set(parentPaneKey, [row])
    }
  }

  const rootRows = rows.filter((row) => !childPaneKeys.has(row.paneKey))
  if (rootRows.length === 0 && rows.length > 0) {
    // Closed orchestration cycles have no roots; keep participants visible as flat rows.
    return { rootRows: [...rows], childrenByParentPaneKey: new Map(), childPaneKeys: new Set() }
  }

  const reachablePaneKeys = new Set<string>()
  for (const rootRow of rootRows) {
    reachablePaneKeys.add(rootRow.paneKey)
  }
  // Set iteration visits newly added descendants once, including cyclic/duplicate edges.
  for (const paneKey of reachablePaneKeys) {
    for (const childRow of childrenByParentPaneKey.get(paneKey) ?? []) {
      reachablePaneKeys.add(childRow.paneKey)
    }
  }

  const unreachableRows = rows.filter((row) => !reachablePaneKeys.has(row.paneKey))
  if (unreachableRows.length === 0) {
    return { rootRows, childrenByParentPaneKey, childPaneKeys }
  }

  const normalizedChildrenByParentPaneKey = new Map(childrenByParentPaneKey)
  const normalizedChildPaneKeys = new Set(childPaneKeys)
  const promotedPaneKeys = new Set<string>()
  for (const row of unreachableRows) {
    if (promotedPaneKeys.has(row.paneKey)) {
      continue
    }
    promotedPaneKeys.add(row.paneKey)
    rootRows.push(row)
    normalizedChildPaneKeys.delete(row.paneKey)
    // Every child of a reachable parent is reachable, so only these parent lists need removal.
    normalizedChildrenByParentPaneKey.delete(row.paneKey)
  }

  return {
    rootRows,
    childrenByParentPaneKey: normalizedChildrenByParentPaneKey,
    childPaneKeys: normalizedChildPaneKeys
  }
}
