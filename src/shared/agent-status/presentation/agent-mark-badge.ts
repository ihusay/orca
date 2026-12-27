import type { AgentListStatus } from './agent-list-status'
import { unreadTone } from './unread-tone'

/** What an agent's icon carries on its corner, most urgent first. */
export type AgentMarkBadge = 'needs' | 'failed' | 'unread' | 'working' | 'monitoring' | null

const AGENT_MARK_BADGE_PRIORITY: Record<Exclude<AgentMarkBadge, null>, number> = {
  needs: 0,
  failed: 1,
  unread: 2,
  working: 3,
  monitoring: 4
}

export function moreUrgentAgentMarkBadge(a: AgentMarkBadge, b: AgentMarkBadge): AgentMarkBadge {
  if (!a) {
    return b
  }
  if (!b) {
    return a
  }
  return AGENT_MARK_BADGE_PRIORITY[a] <= AGENT_MARK_BADGE_PRIORITY[b] ? a : b
}

/** One agent's own badge: running agents are never unread, and a read finish carries none. */
export function agentMarkBadge(status: AgentListStatus, unread: boolean): AgentMarkBadge {
  if (status === 'working' || status === 'monitoring') {
    return status
  }
  const tone = unreadTone(status)
  return tone === 'done' ? (unread ? 'unread' : null) : tone
}
