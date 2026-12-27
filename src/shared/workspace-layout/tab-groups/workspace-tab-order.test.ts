import { expect, it } from 'vitest'
import { createNonSecureContextUuid } from '../../identifiers/non-secure-context-uuid'
import { paneIdentityKey } from '../stable-pane-id'
import { compareSessionPlaces, indexWorkspaceTabOrder } from './workspace-tab-order'

const leaf = (groupId: string) => ({ type: 'leaf' as const, groupId })
const tabOfPane = new Map<string, string>()
/** Pane keys name their pane by UUID; the map is keyed by that, so tests read it back by tab. */
const pane = (tab: string, n: number): string => {
  const key = `${tab}:${createNonSecureContextUuid()}`
  tabOfPane.set(paneIdentityKey(key), `${tab}${n}`)
  return key
}
const placed = (order: Map<string, number>): string[] =>
  [...order].toSorted(([, a], [, b]) => a - b).map(([key]) => tabOfPane.get(key)!)

it('orders panes by the group layout, then the tab bar, then the split', () => {
  const order = indexWorkspaceTabOrder({
    groups: [
      { id: 'right', tabOrder: ['c'] },
      { id: 'left', tabOrder: ['b', 'a'] }
    ],
    groupLayout: {
      type: 'split',
      direction: 'horizontal',
      first: leaf('left'),
      second: leaf('right')
    },
    tabs: [
      { id: 'a', paneKeys: [pane('a', 1), pane('a', 2)] },
      { id: 'b', paneKeys: [pane('b', 1)] },
      { id: 'c', paneKeys: [pane('c', 1)] },
      { id: 'loose', paneKeys: [pane('loose', 1)] }
    ]
  })
  expect(placed(order)).toEqual(['b1', 'a1', 'a2', 'c1', 'loose1'])
})

it("leads a bot's page with its Home", () => {
  const order = indexWorkspaceTabOrder({
    groups: [{ id: 'g', tabOrder: ['a', 'home'] }],
    tabs: [
      { id: 'a', paneKeys: [pane('a', 1)] },
      { id: 'home', paneKeys: [pane('home', 1)] }
    ],
    leadTabId: 'home'
  })
  expect(placed(order)).toEqual(['home1', 'a1'])
})

it('puts sessions without a tab last, oldest first, undated ones after them', () => {
  const sessions = [
    { paneKey: 'undated' },
    { paneKey: 'newer', createdAt: 20 },
    { paneKey: 'second', order: 1, createdAt: 1 },
    { paneKey: 'older', createdAt: 10 },
    { paneKey: 'first', order: 0, createdAt: 99 }
  ]
  expect(sessions.toSorted(compareSessionPlaces).map(({ paneKey }) => paneKey)).toEqual([
    'first',
    'second',
    'older',
    'newer',
    'undated'
  ])
})
