import { describe, expect, it } from 'vitest'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { AGENT_STATUS_STALE_AFTER_MS } from '#shared/agent-status/contracts/agent-status-freshness'
import { worktreeUsageLimited } from './worktree-usage-limited'

const NOW = 10 * AGENT_STATUS_STALE_AFTER_MS
const OLD = NOW - 2 * AGENT_STATUS_STALE_AFTER_MS

const failedRow = (updatedAt: number, error?: string): RuntimeWorktreeAgentRow =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the rule reads only these fields.
  ({
    state: 'done',
    interrupted: false,
    updatedAt,
    mainAgent: {
      state: 'done',
      stateStartedAt: updatedAt,
      outcome: 'failure',
      ...(error ? { failure: { error } } : {})
    }
  }) as RuntimeWorktreeAgentRow

describe('worktreeUsageLimited', () => {
  it('needs every current failure to be a limit', () => {
    const limited = failedRow(NOW, 'usage_limit_exceeded')
    expect(worktreeUsageLimited([limited], NOW)).toBe(true)
    expect(worktreeUsageLimited([limited, failedRow(NOW)], NOW)).toBe(false)
    expect(worktreeUsageLimited([], NOW)).toBe(false)
  })

  it('ignores a failure too old for the workspace status', () => {
    const limited = failedRow(NOW, 'usage_limit_exceeded')
    expect(worktreeUsageLimited([limited, failedRow(OLD)], NOW)).toBe(true)
  })

  it('counts every failure when none is fresh by this clock', () => {
    expect(worktreeUsageLimited([failedRow(OLD, 'usage_limit_exceeded')], NOW)).toBe(true)
    expect(worktreeUsageLimited([failedRow(OLD)], NOW)).toBe(false)
  })
})
