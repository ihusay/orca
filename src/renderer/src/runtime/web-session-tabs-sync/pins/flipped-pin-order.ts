import { partitionPinnedTabOrder } from '#shared/workspace-layout/tab-groups/tab-order'
import type { Tab, TabGroup } from '#shared/workspace-layout/tab-groups/tab-types'

/** A pin another client set or cleared moves its tab as pinning it here would. */
export function withFlippedPinsMoved(
  groups: TabGroup[] | null,
  before: readonly Tab[],
  after: readonly Tab[] | null
): TabGroup[] | null {
  const pinnedBefore = new Map(before.map((tab) => [tab.id, tab.isPinned === true]))
  const flipped = (after ?? []).filter((tab) => {
    const was = pinnedBefore.get(tab.id)
    return was !== undefined && was !== (tab.isPinned === true)
  })
  if (!groups || !after || flipped.length === 0) {
    return groups
  }
  return groups.map((group) => {
    const tabOrder = flipped
      .filter((tab) => group.tabOrder.includes(tab.id))
      .reduce((order, tab) => partitionPinnedTabOrder(order, after, tab.id), group.tabOrder)
    return tabOrder === group.tabOrder ? group : { ...group, tabOrder }
  })
}
