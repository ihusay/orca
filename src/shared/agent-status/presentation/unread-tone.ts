import type { AgentDotState } from '../../agent-dot-state'

export type UnreadTone = 'needs' | 'failed' | 'done'

/** How an unread agent row is colored; null keeps its neutral emphasis. `done` also earns the blue dot. */
export function unreadTone(dotState: AgentDotState, needsAttention = false): UnreadTone | null {
  if (
    needsAttention ||
    dotState === 'waiting' ||
    dotState === 'blocked' ||
    dotState === 'permission'
  ) {
    return 'needs'
  }
  return dotState === 'failed' || dotState === 'done' ? dotState : null
}
