import { describe, expect, it } from 'vitest'
import type { HomeBotRow } from '../home/bots/home-bot-row-views'
import { recentBotQuickActions } from './recent-bot-quick-actions'

const row = (id: string, activityAt: number, kind = 'bot', hostLabel = 'bjc'): HomeBotRow =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only these fields of a row are read.
  ({
    kind,
    activityAt,
    hostLabel,
    pairedHostId: 'host-1',
    executionHost: 'local',
    bot: { id, name: id, folderWorkspaceId: `folder-${id}` }
  }) as unknown as HomeBotRow

describe('recent bot quick actions', () => {
  it('lists the three most recently active bots, and no rooms', () => {
    const rows = [row('a', 1), row('b', 4), row('room', 9, 'group'), row('c', 3), row('d', 2)]
    expect(recentBotQuickActions(rows, (name) => name).map((item) => item.title)).toEqual([
      'b',
      'c',
      'd'
    ])
  })

  it('clips a computer name the bridge would refuse', () => {
    const [item] = recentBotQuickActions([row('a', 1, 'bot', 'x'.repeat(500))], (name) => name)
    expect(item.subtitle).toHaveLength(200)
  })
})
