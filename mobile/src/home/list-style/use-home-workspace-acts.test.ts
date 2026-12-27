// Two computers can list the same workspace id: a tap must reach the one whose row was tapped, and a
// computer that stopped answering must not show a session as still running.
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import { expect, it, vi } from 'vitest'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { mountFixture } from '../../test-support/mount-fixture'
import { workspaceMainSessions } from '../../worktree/agent-lineage/workspace-main-sessions'
import { rowWithoutLiveState } from '../../worktree/row-presentation/row-without-live-state'
import {
  sessionDotState,
  sessionUnread
} from '../../worktree/row-presentation/simple-session-row-state'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { homeSessionsOpenKey, useHomeWorkspaceActs } from './use-home-workspace-acts'

vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'ios', select: () => undefined }
}))

const workspace = () => mountFixture<Worktree>({ worktreeId: 'repo-1::/w/feature', unread: true })

it('acts on the tapped computer, and keeps its acts across a poll', () => {
  const onOpen = vi.fn()
  const onOpenMenu = vi.fn()
  const onToggleCollapsed = vi.fn()
  let acts: ReturnType<typeof useHomeWorkspaceActs> | undefined
  const List = ({ rows }: { rows: [Worktree, Worktree] }) => {
    const owner = new Map([
      [rows[0], 'a'],
      [rows[1], 'b']
    ])
    acts = useHomeWorkspaceActs({
      allRows: rows,
      computerOf: (row) => owner.get(row),
      onOpen,
      onOpenMenu,
      onToggleCollapsed
    })
    return null
  }
  let list: ReturnType<typeof create> | undefined
  act(() => {
    list = create(createElement(List, { rows: [workspace(), workspace()] }))
  })
  const before = acts?.actsByComputer.get('b')
  const kept = workspace()
  before?.open(kept, 'tab-1:0')
  before?.toggleSessions(kept)
  expect(onOpen).toHaveBeenCalledWith(kept, 'b', 'tab-1:0')
  expect(onToggleCollapsed).toHaveBeenCalledWith(homeSessionsOpenKey(kept, 'b'))
  expect(homeSessionsOpenKey(kept, 'a')).not.toBe(homeSessionsOpenKey(kept, 'b'))

  act(() => list?.update(createElement(List, { rows: [workspace(), workspace()] })))
  expect(acts?.actsByComputer.get('b')).toBe(before)

  // Sessions that just changed places: the tap may have been meant for another one.
  acts?.rowsMoved()
  before?.open(kept)
  expect(onOpen).toHaveBeenCalledTimes(1)
  act(() => list?.unmount())
})

it('claims no state for the sessions of a computer that is not answering', () => {
  const now = 1_000_000
  const agent = mountFixture<RuntimeWorktreeAgentRow>({
    paneKey: 'tab-1:0',
    state: 'working',
    updatedAt: now,
    stateStartedAt: now,
    conversationName: 'Fix checkout',
    subagents: [{ id: 'sub-1', state: 'working', startedAt: now }]
  })
  expect(sessionDotState(agent, now)).toBe('working')
  const row = rowWithoutLiveState({ ...workspace(), agents: [agent] })
  const [resting] = row.agents ?? []
  expect(resting && sessionDotState(resting, now)).toBe('idle')
  expect(resting && sessionUnread(row, resting)).toBe(false)
  expect(workspaceMainSessions([agent], true)[0]?.subagents).toHaveLength(1)
  expect(workspaceMainSessions(row.agents ?? [], false)[0]?.subagents).toEqual([])
})
