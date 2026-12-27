// One order for a workspace's sessions, on every client: where the tab bar shows them.
import { paneIdentityKey } from '../stable-pane-id'
import { groupsInLayoutOrder } from './group-layout-order'
import type { TabGroupLayoutNode } from './tab-types'

export type TabOrderSource = {
  groups: readonly { id: string; tabOrder: readonly string[] }[]
  groupLayout?: TabGroupLayoutNode | null
  /** The workspace's tabs by top-level id, panes in layout order. Tabs no group lists follow in this order. */
  tabs: readonly { id: string; paneKeys: readonly string[] }[]
  /** Leads its group whatever its place there (a bot's Home), as the tab bar shows it. */
  leadTabId?: string | null
}

/** Each pane's place in the tab bar, by pane identity: groups as laid out, tabs left to right, then split panes. */
export function indexWorkspaceTabOrder(source: TabOrderSource): Map<string, number> {
  const panesByTabId = new Map(source.tabs.map((tab) => [tab.id, tab.paneKeys]))
  const placed = new Set<string>()
  const order = new Map<string, number>()
  const place = (tabId: string): void => {
    const paneKeys = panesByTabId.get(tabId)
    if (!paneKeys || placed.has(tabId)) {
      return
    }
    placed.add(tabId)
    for (const paneKey of paneKeys) {
      const key = paneIdentityKey(paneKey)
      if (!order.has(key)) {
        order.set(key, order.size)
      }
    }
  }
  for (const group of groupsInLayoutOrder(source)) {
    if (source.leadTabId && group.tabOrder.includes(source.leadTabId)) {
      place(source.leadTabId)
    }
    group.tabOrder.forEach(place)
  }
  source.tabs.forEach((tab) => place(tab.id))
  return order
}

export type SessionPlace = {
  paneKey: string
  /** Its place in the tab bar; absent with no open tab. */
  order?: number
  /** When the host made the session. */
  createdAt?: number
}

/** Sessions with a tab as the tab bar shows them, then the rest oldest first, then undated ones. */
export function compareSessionPlaces(a: SessionPlace, b: SessionPlace): number {
  return (
    compareKnownFirst(a.order, b.order) ||
    compareKnownFirst(a.createdAt, b.createdAt) ||
    (a.paneKey < b.paneKey ? -1 : a.paneKey > b.paneKey ? 1 : 0)
  )
}

function compareKnownFirst(a: number | undefined, b: number | undefined): number {
  if (a === undefined || b === undefined) {
    return a === b ? 0 : a === undefined ? 1 : -1
  }
  return a - b
}
