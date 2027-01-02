import { describe, expect, it } from 'vitest'
import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import type { WorkerCrew } from '#shared/agent-status/presentation/worker-crew'
import { buildAgentMarkStackSummary } from './WorktreeCardAgentMarkStack'

const row = (
  paneKey: string,
  state: 'done' | 'working' | 'waiting',
  extra: { crew?: WorkerCrew; failed?: boolean; rowSource?: 'subagent' } = {}
): DashboardAgentRow =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the summary reads only these fields.
  ({
    paneKey,
    agentType: 'claude',
    state,
    crew: extra.crew,
    rowSource: extra.rowSource,
    entry: {
      state,
      paneKey,
      ...(extra.failed ? { mainAgent: { state: 'done', outcome: 'failure' } } : {})
    }
  }) as unknown as DashboardAgentRow

const crew = (part: Partial<WorkerCrew>): WorkerCrew => ({
  running: 1,
  total: 2,
  failed: 0,
  needsYou: false,
  ...part
})

const badge = (owner: DashboardAgentRow, children: DashboardAgentRow[]) =>
  buildAgentMarkStackSummary([owner], undefined, new Map([[owner.paneKey, children]])).marks[0]
    .badge

describe('the agent mark of a coordinator', () => {
  it('waits for its running workers, also when one failed', () => {
    const owner = row('a', 'done', { crew: crew({ failed: 1 }) })
    expect(badge(owner, [row('b', 'working'), row('c', 'done', { failed: true })])).toBe(
      'monitoring'
    )
  })

  it('asks when a worker asks', () => {
    const owner = row('a', 'done', { crew: crew({ needsYou: true }) })
    expect(badge(owner, [row('b', 'waiting')])).toBe('needs')
  })

  it('still shows what its sub-agents do', () => {
    const owner = row('a', 'done', { crew: crew({}) })
    expect(badge(owner, [row('b', 'working', { rowSource: 'subagent' })])).toBe('working')
  })
})
