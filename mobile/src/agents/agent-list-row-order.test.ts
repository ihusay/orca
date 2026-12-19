import { expect, it } from 'vitest'
import { byLastMessage, unseenFirst, type AgentListRow } from './agent-list-rows'

const row = (key: string, dotState: AgentListRow['dotState'], placedAt: number, unread = false) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ordering reads only these fields.
  ({
    key,
    hostId: 'h',
    dotState,
    placedAt,
    timeAt: placedAt,
    unread,
    stale: false,
    place: 'open'
  }) as AgentListRow

it('puts what needs you first, then keeps the last-message order', () => {
  const rows = [
    row('read-new', 'done', 9),
    row('working-old', 'working', 1),
    row('unread', 'done', 2, true),
    row('failed', 'failed', 3),
    row('needs', 'permission', 4),
    row('unread-idle', 'idle', 5, true)
  ]
  expect(rows.sort(unseenFirst(byLastMessage)).map(({ key }) => key)).toEqual([
    'needs',
    'failed',
    'unread',
    'read-new',
    'unread-idle',
    'working-old'
  ])
})
