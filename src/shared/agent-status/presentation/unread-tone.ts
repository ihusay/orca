import type { AgentDotState } from '../../agent-dot-state'
import { agentListStatusNeedsYou } from './agent-list-status'

export type UnreadTone = 'needs' | 'failed' | 'done'

/** How an unread agent row is colored; null keeps its neutral emphasis. `done` also earns the blue dot. */
export function unreadTone(dotState: AgentDotState, needsAttention = false): UnreadTone | null {
  if (needsAttention || agentListStatusNeedsYou(dotState)) {
    return 'needs'
  }
  if (dotState === 'failed') {
    return 'failed'
  }
  return dotState === 'done' || dotState === 'interrupted' || dotState === 'unconfirmed'
    ? 'done'
    : null
}
