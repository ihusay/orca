import { describe, expect, it } from 'vitest'
import { agentTurnHitUsageLimit } from '../../agent-status/lifecycle/agent-turn-usage-limit'
import { structuredAgentSessionAgentStatus } from './structured-agent-session-agent-status'

const usageLimitContinue = { turnItemId: 'turn', resetsAt: 1, state: 'off' } as const

function hitLimit(summary: Parameters<typeof structuredAgentSessionAgentStatus>[0]): boolean {
  return agentTurnHitUsageLimit(structuredAgentSessionAgentStatus(summary).mainAgent.failure)
}

describe('a chat stopped at its usage limit', () => {
  it('says so on its status row', () => {
    expect(hitLimit({ status: 'idle', turnOutcome: 'failure', usageLimitContinue })).toBe(true)
  })

  it('is a plain failure without a limit, and no failure once it runs again', () => {
    expect(hitLimit({ status: 'idle', turnOutcome: 'failure' })).toBe(false)
    expect(hitLimit({ status: 'working', turnOutcome: 'failure', usageLimitContinue })).toBe(false)
    expect(hitLimit({ status: 'idle', turnOutcome: 'success', usageLimitContinue })).toBe(false)
  })
})
