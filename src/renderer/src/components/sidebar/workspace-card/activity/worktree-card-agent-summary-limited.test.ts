import { describe, expect, it } from 'vitest'
import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import { summaryFailuresLimited } from './worktree-card-agent-summary'

const row = (state: 'done' | 'waiting', error?: string | null): DashboardAgentRow =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the summary reads only these fields.
  ({
    paneKey: `${state}:${error}`,
    state,
    entry: {
      state,
      updatedAt: 1,
      ...(error === undefined
        ? {}
        : {
            mainAgent: {
              state: 'done',
              stateStartedAt: 1,
              outcome: 'failure',
              ...(error ? { failure: { error } } : {})
            }
          })
    }
  }) as unknown as DashboardAgentRow

describe('summaryFailuresLimited', () => {
  const limited = row('done', 'usage_limit_exceeded')

  it('stays limited while another agent waits on you', () => {
    expect(summaryFailuresLimited([row('waiting'), limited])).toBe(true)
  })

  it('gives way to a real failure', () => {
    expect(summaryFailuresLimited([limited, row('done', null)])).toBe(false)
    expect(summaryFailuresLimited([row('waiting')])).toBe(false)
  })
})
