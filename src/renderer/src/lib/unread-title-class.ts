import type { AgentDotState } from '#shared/agent-dot-state'
import { unreadTone, type UnreadTone } from '#shared/agent-status/presentation/unread-tone'

export const UNREAD_TITLE_CLASS: Record<UnreadTone, string> = {
  needs: 'text-agent-question-text',
  failed: 'text-destructive',
  done: 'text-unread-text'
}

export function unreadTitleClass(
  dotState: AgentDotState,
  isUnvisited: boolean,
  /** Also set for a usage limit, whose mark is the same orange. */
  needsAttention = false
): string | null {
  if (!isUnvisited) {
    return null
  }
  const tone = unreadTone(dotState, needsAttention)
  return tone ? UNREAD_TITLE_CLASS[tone] : null
}
