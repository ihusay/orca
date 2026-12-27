// The left list follows this window's own tab bar: each agent's place in it, by pane.
import type { AppState } from '@/store/types'
import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import {
  findBotHomeTab,
  pinnedFirst,
  withBotHomeFirstTabIds,
  type HomeBotLookup
} from '@/lib/workspace/tabs/order/pinned-home-order'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { paneIdentityKey, parsePaneKey } from '#shared/workspace-layout/stable-pane-id'
import {
  compareSessionPlaces,
  indexWorkspaceTabOrder
} from '#shared/workspace-layout/tab-groups/workspace-tab-order'
import { collectTerminalLayoutPaneLeafIds } from '#shared/workspace-layout/terminal-topology/terminal-pane-tree'

export type AgentTabOrder = ReadonlyMap<string, number>

type AgentTabOrderState = Pick<
  AppState,
  | 'groupsByWorktree'
  | 'layoutByWorktree'
  | 'unifiedTabsByWorktree'
  | 'terminalLayoutsByTabId'
  | 'tabBarOrderByWorktree'
  | 'tabsByWorktree'
>

const paneKeysOfTerminal = (state: AgentTabOrderState, tabId: string): string[] => [
  ...collectTerminalLayoutPaneLeafIds(state.terminalLayoutsByTabId[tabId]).map(
    (leafId) => `${tabId}:${leafId}`
  ),
  // The tab itself: where a pane its layout does not name yet goes.
  tabId
]

function readAgentTabOrder(
  state: AgentTabOrderState,
  worktreeId: string,
  homeBotFor: HomeBotLookup | null
): AgentTabOrder {
  const groups = state.groupsByWorktree[worktreeId] ?? []
  const unified = state.unifiedTabsByWorktree[worktreeId] ?? []
  if (groups.length === 0 || unified.length === 0) {
    const tabs = (state.tabsByWorktree[worktreeId] ?? []).toSorted(
      (a, b) => a.sortOrder - b.sortOrder
    )
    const isPinned = new Map(tabs.map((tab) => [tab.id, tab.isPinned === true]))
    const tabOrder = [
      ...new Set([...(state.tabBarOrderByWorktree[worktreeId] ?? []), ...tabs.map((tab) => tab.id)])
    ]
    return indexWorkspaceTabOrder({
      groups: [{ id: worktreeId, tabOrder: pinnedFirst(tabOrder, (id) => !!isPinned.get(id)) }],
      tabs: tabs.map((tab) => ({ id: tab.id, paneKeys: paneKeysOfTerminal(state, tab.id) }))
    })
  }
  return indexWorkspaceTabOrder({
    // As the strip draws it: a tab its group's order misses goes last, then pinned ones lead.
    groups: groups.map((group) => {
      const listed = new Set(group.tabOrder)
      const groupTabs = unified.filter((tab) => tab.groupId === group.id)
      const missing = groupTabs.filter((tab) => !listed.has(tab.id)).map((tab) => tab.id)
      const tabOrder = [...group.tabOrder, ...missing]
      return { id: group.id, tabOrder: withBotHomeFirstTabIds(tabOrder, groupTabs, homeBotFor) }
    }),
    groupLayout: state.layoutByWorktree[worktreeId],
    leadTabId: homeBotFor ? findBotHomeTab(unified, homeBotFor)?.id : null,
    tabs: unified.map((tab) => ({
      id: tab.id,
      paneKeys:
        tab.contentType === 'terminal'
          ? paneKeysOfTerminal(state, tab.entityId)
          : tab.contentType === 'agent-session'
            ? [chatPaneKey(tab.entityId)]
            : []
    }))
  })
}

/** Keeps one map until an agent's place changes; unrelated store writes cost one walk of buckets. */
export function createAgentTabOrderSelector(
  worktreeId: string,
  homeBotFor: HomeBotLookup | null
): (state: AgentTabOrderState) => AgentTabOrder {
  let inputs: readonly unknown[] = []
  let order: AgentTabOrder = new Map()
  return (state) => {
    const unified = state.unifiedTabsByWorktree[worktreeId]
    const terminals = state.tabsByWorktree[worktreeId]
    const next = [
      state.groupsByWorktree[worktreeId],
      state.layoutByWorktree[worktreeId],
      unified,
      terminals,
      state.tabBarOrderByWorktree[worktreeId],
      ...(terminals ?? []).map((tab) => state.terminalLayoutsByTabId[tab.id])
    ]
    if (next.length === inputs.length && next.every((value, index) => value === inputs[index])) {
      return order
    }
    inputs = next
    const read = readAgentTabOrder(state, worktreeId, homeBotFor)
    if (read.size !== order.size || [...read].some(([key, place]) => order.get(key) !== place)) {
      order = read
    }
    return order
  }
}

function placeOf(order: AgentTabOrder, paneKey: string): number | undefined {
  const tabId = parsePaneKey(paneKey)?.tabId
  return (
    order.get(paneIdentityKey(paneKey)) ??
    (tabId === undefined ? undefined : order.get(paneIdentityKey(tabId)))
  )
}

/** Agents with a tab in the tab bar's order; the rest stay after them as they came. */
export function rootKeysInTabOrder(
  rootKeys: readonly string[],
  order: AgentTabOrder
): readonly string[] {
  const placed = rootKeys.flatMap((paneKey) => {
    const place = placeOf(order, paneKey)
    return place === undefined ? [] : [{ paneKey, order: place }]
  })
  const sorted = placed.toSorted(compareSessionPlaces).map((root) => root.paneKey)
  const held = new Set(sorted)
  const next = [...sorted, ...rootKeys.filter((key) => !held.has(key))]
  return next.every((key, index) => key === rootKeys[index]) ? rootKeys : next
}

/** Rows in the same order, each root followed by its own sub-agents as they came. */
export function agentRowsInTabOrder(
  rows: DashboardAgentRow[],
  order: AgentTabOrder
): DashboardAgentRow[] {
  const byPaneKey = new Map(rows.map((row) => [row.paneKey, row]))
  const rootOf = (row: DashboardAgentRow): string => {
    const seen = new Set<string>()
    let current = row
    while (!seen.has(current.paneKey)) {
      seen.add(current.paneKey)
      const parentKey = current.lineage?.parentPaneKey
      const parent = parentKey ? byPaneKey.get(parentKey) : undefined
      if (!parent) {
        break
      }
      current = parent
    }
    return current.paneKey
  }
  const rowsByRoot = Map.groupBy(rows, rootOf)
  const roots = [...rowsByRoot.keys()]
  const sorted = rootKeysInTabOrder(roots, order)
  return sorted === roots ? rows : sorted.flatMap((key) => rowsByRoot.get(key) ?? [])
}
