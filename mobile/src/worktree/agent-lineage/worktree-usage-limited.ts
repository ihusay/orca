import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { isAgentStatusFresh } from '#shared/agent-status/contracts/agent-status-freshness'
import { agentVerdictDisplayMark } from '#shared/agent-status/lifecycle/agent-main-agent-verdict'
import { agentTurnHitUsageLimit } from '#shared/agent-status/lifecycle/agent-turn-usage-limit'

/** Whether every failure behind a workspace's failed state only waits for usage to reset. */
export function worktreeUsageLimited(
  agents: readonly RuntimeWorktreeAgentRow[] = [],
  now = Date.now()
): boolean {
  const failed = agents.filter((agent) => agentVerdictDisplayMark(agent) === 'failed')
  // The host's status drops old failures. With none fresh, the clocks disagree, so count them all.
  const fresh = failed.filter((agent) => isAgentStatusFresh(agent, now))
  const counted = fresh.length > 0 ? fresh : failed
  return (
    counted.length > 0 && counted.every((agent) => agentTurnHitUsageLimit(agent.mainAgent?.failure))
  )
}
