import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { agentEntryCompletionAt } from '#shared/agent-status/lifecycle/agent-completion-time'
import { finishedRecently } from '#shared/agent-status/presentation/recent-finish'
import { activityThreadStatusId } from './activity-thread-presentation'
import type { AgentPaneThread } from './activity-thread-types'

/** Whether a read thread's finish is under a day old, so its check stays green. */
export function useThreadFinishedRecently(thread: AgentPaneThread): boolean {
  const entry = thread.paneEntry ?? thread.currentAgentEntry
  const finishedAt = entry ? agentEntryCompletionAt(entry) : thread.latestTimestamp
  const readDone = !thread.unread && activityThreadStatusId(thread) === 'done'
  return useNowSnapshot(
    30_000,
    (now) => readDone && finishedRecently(finishedAt, now),
    readDone && finishedAt !== null
  )
}
