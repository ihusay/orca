import { expect, it } from 'vitest'
import type { RuntimeMobileSessionTabsSnapshot } from '#shared/remote-runtime/session-graph/runtime-session-contracts'
import { workspaceAgentTabs } from './workspace-agent-tabs'

const LEAVES: Record<string, string> = {
  a: '11111111-1111-4111-8111-111111111111',
  b: '22222222-2222-4222-8222-222222222222',
  c: '33333333-3333-4333-8333-333333333333'
}
const terminal = (id: string, isPinned = false) => ({
  type: 'terminal',
  id: `${id}::${LEAVES[id]}`,
  parentTabId: id,
  leafId: LEAVES[id],
  isPinned
})
const order = (tabGroups?: { id: string; tabOrder: string[] }[]) => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the order reads only these fields.
  const snapshot = {
    worktree: 'w',
    tabs: [terminal('a'), terminal('b', true), terminal('c')],
    tabGroups
  } as unknown as RuntimeMobileSessionTabsSnapshot
  const tabs = workspaceAgentTabs(snapshot, { homeSessionId: null, holdsTab: () => true })
  return [...tabs.values()]
    .flatMap((tab) => (tab ? [tab] : []))
    .toSorted((a, b) => a.order - b.order)
    .map((tab) => tab.pinTabId)
}

it('puts a pinned tab first even where the saved order does not', () => {
  expect(order([{ id: 'g', tabOrder: ['c', 'a', 'b'] }])).toEqual(['b', 'c', 'a'])
  expect(order()).toEqual(['b', 'a', 'c'])
})
