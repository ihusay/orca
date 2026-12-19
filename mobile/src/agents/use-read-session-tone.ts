import { useCallback } from 'react'
import { finishedRecently } from '#shared/agent-status/presentation/recent-finish'
import { useSharedNowSnapshot } from '../hooks/use-now'
import { useAgentSpinnerActive } from './presentation/agent-spinner-visibility'
import type { AgentDotState } from '../worktree/agent-lineage/agent-row-display'

const isRecent = (recent: boolean): boolean => recent

/** How a session's row draws once read: `recent` for a finish under a day old, `quiet` for an older one
 *  or an idle agent, null for any other state. Redrawn only when it flips, on the clock its age reads. */
export function useReadSessionTone(
  dotState: AgentDotState,
  at: number,
  unread: boolean
): 'recent' | 'quiet' | null {
  const active = useAgentSpinnerActive()
  const done = dotState === 'done' && !unread
  const select = useCallback((now: number) => done && finishedRecently(at, now), [done, at])
  // An old finish never turns recent again, so only a recent one needs the clock.
  const recent = useSharedNowSnapshot(30_000, select, done && active, isRecent)
  if (recent) {
    return 'recent'
  }
  return done || (dotState === 'idle' && !unread) ? 'quiet' : null
}
