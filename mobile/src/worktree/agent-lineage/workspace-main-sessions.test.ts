import { expect, it, vi } from 'vitest'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { mountFixture } from '../../test-support/mount-fixture'
import {
  mainSessionsInTabOrder,
  workspaceMainSessions
} from './workspace-main-sessions'

vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'ios' }
}))

const NOW = 1_800_000_000_000
const row = (paneKey: string, fields: Partial<RuntimeWorktreeAgentRow> = {}) =>
  mountFixture<RuntimeWorktreeAgentRow>({
    paneKey,
    parentPaneKey: null,
    state: 'done',
    agentType: 'claude',
    prompt: '',
    interrupted: false,
    stateStartedAt: NOW,
    updatedAt: NOW,
    ...fields
  })
const names = (sessions: ReturnType<typeof workspaceMainSessions>) =>
  sessions.map(({ row: { paneKey }, subagents }) => [
    paneKey,
    subagents.map((sub) => (sub.kind === 'pane' ? sub.row.paneKey : sub.childRow.id))
  ])

it('puts every level of sub-agents under its main session', () => {
  const sessions = workspaceMainSessions(
    [
      row('main'),
      row('grandchild', { parentPaneKey: 'child' }),
      row('child', { parentPaneKey: 'main' }),
      row('other'),
      row('worker', { parentPaneKey: 'in-another-workspace' })
    ],
    true
  )
  expect(names(sessions)).toEqual([
    ['main', ['child', 'grandchild']],
    ['other', []],
    ['worker', []]
  ])
})

it('orders sessions as the tab bar does, then those with no tab, oldest first', () => {
  const tab = (order: number) => ({ id: '', pinTabId: '', pinned: false, canPin: true, order })
  const sessions = workspaceMainSessions(
    [
      row('no-tab-new', { sessionCreatedAt: 2 }),
      row('second', { tab: tab(1) }),
      row('no-tab-old', { sessionCreatedAt: 1 }),
      row('first', { tab: tab(0) })
    ],
    true
  )
  expect(mainSessionsInTabOrder(sessions).map((session) => session.row.paneKey)).toEqual([
    'first',
    'second',
    'no-tab-old',
    'no-tab-new'
  ])
})

