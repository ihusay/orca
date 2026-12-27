// Where each agent of a workspace sits in its tab bar, read from the session tab rows main already holds.
import type { RuntimeMobileSessionTabsSnapshot } from '#shared/remote-runtime/session-graph/runtime-session-contracts'
import type {
  RuntimeWorktreeAgentRow,
  RuntimeWorktreeAgentTab
} from '#shared/worktree/catalog/runtime-worktree-contracts'
import { sessionTabPaneKey } from '#shared/remote-runtime/session-graph/session-tab-pane-key'
import { paneIdentityKey } from '#shared/workspace-layout/stable-pane-id'
import { indexWorkspaceTabOrder } from '#shared/workspace-layout/tab-groups/workspace-tab-order'
import { collectTerminalLayoutPaneLeafIds } from '#shared/workspace-layout/terminal-topology/terminal-pane-tree'

type AgentCapableTab = Extract<
  RuntimeMobileSessionTabsSnapshot['tabs'][number],
  { type: 'terminal' | 'agent-session' }
>

export type WorkspaceAgentTabFacts = {
  /** The bot Home this list pins, null off a bot's page. */
  homeSessionId: string | null
  /** Whether main's layout holds the tab, so a pin there is stored and moves it. */
  holdsTab: (tabId: string) => boolean
}

/** Tabs by the pane identity they show; null where several tabs show one pane. */
export type WorkspaceAgentTabs = ReadonlyMap<string, RuntimeWorktreeAgentTab | null>

export function workspaceAgentTabs(
  snapshot: RuntimeMobileSessionTabsSnapshot,
  facts: WorkspaceAgentTabFacts
): WorkspaceAgentTabs {
  const rows = snapshot.tabs.flatMap((tab) => {
    const paneKey =
      tab.type === 'terminal' || tab.type === 'agent-session' ? sessionTabPaneKey(tab) : undefined
    return paneKey && (tab.type === 'terminal' || tab.type === 'agent-session')
      ? [{ tab, paneKey, pinTabId: tab.type === 'terminal' ? tab.parentTabId : tab.id }]
      : []
  })
  const isHome = (tab: AgentCapableTab): boolean =>
    tab.type === 'agent-session' && tab.sessionId === facts.homeSessionId
  const rowsByTopLevel = Map.groupBy(rows, (row) => row.pinTabId)
  // A saved or reordered layout can list a pinned tab after others; the tab bar still shows it first.
  const pinned = new Set(rows.flatMap((row) => (row.tab.isPinned === true ? [row.pinTabId] : [])))
  const leadTabId = rows.find((row) => isHome(row.tab))?.pinTabId
  const rank = (id: string): number => (id === leadTabId ? 0 : pinned.has(id) ? 1 : 2)
  const pinnedFirst = (a: string, b: string): number => rank(a) - rank(b)
  const order = indexWorkspaceTabOrder({
    groups: (snapshot.tabGroups ?? []).map((group) => ({
      id: group.id,
      tabOrder: group.tabOrder.toSorted(pinnedFirst)
    })),
    groupLayout: snapshot.tabGroupLayout,
    leadTabId,
    tabs: [...rowsByTopLevel]
      .map(([id, panes]) => ({ id, paneKeys: inPaneOrder(panes) }))
      .toSorted((a, b) => pinnedFirst(a.id, b.id))
  })
  const tabs = new Map<string, RuntimeWorktreeAgentTab | null>()
  for (const { tab, paneKey, pinTabId } of rows) {
    const key = paneIdentityKey(paneKey)
    tabs.set(
      key,
      tabs.has(key)
        ? null
        : {
            id: tab.id,
            pinTabId,
            pinned: tab.isPinned === true || isHome(tab),
            order: order.get(key) ?? order.size,
            // On a bot's page Home stays pinned and its side chats never pin.
            canPin:
              (tab.type === 'terminal' || facts.homeSessionId === null) && facts.holdsTab(pinTabId)
          }
    )
  }
  return tabs
}

function inPaneOrder(panes: readonly { tab: AgentCapableTab; paneKey: string }[]): string[] {
  const layout = panes.flatMap(({ tab }) =>
    tab.type === 'terminal' && tab.parentLayout ? [tab.parentLayout] : []
  )[0]
  const leafIds: string[] = layout ? collectTerminalLayoutPaneLeafIds(layout) : []
  const place = (tab: AgentCapableTab): number => {
    const index = tab.type === 'terminal' ? leafIds.indexOf(tab.leafId) : -1
    return index === -1 ? leafIds.length : index
  }
  return panes.toSorted((a, b) => place(a.tab) - place(b.tab)).map((pane) => pane.paneKey)
}

export function agentTabOf(
  tabs: WorkspaceAgentTabs,
  row: Pick<RuntimeWorktreeAgentRow, 'paneKey'>
): RuntimeWorktreeAgentTab | undefined {
  return tabs.get(paneIdentityKey(row.paneKey)) ?? undefined
}

/** Changes when a pane's place, pin or whether it can be pinned does; not for titles or selection. */
export function workspaceAgentTabsFingerprint(tabs: WorkspaceAgentTabs): string {
  return JSON.stringify(
    [...tabs.values()]
      .flatMap((tab) => (tab ? [tab] : []))
      .toSorted((a, b) => a.order - b.order)
      .map((tab) => [tab.id, tab.pinned, tab.canPin])
  )
}
