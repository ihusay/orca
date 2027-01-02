import {
  AGENT_LIST_STATUS_RANK,
  type AgentListStatus
} from '#shared/agent-status/presentation/agent-list-status'
import {
  activityThreadHitUsageLimit,
  activityThreadStatusId
} from '../../../activity/threads/activity-thread-presentation'
import { finishWaitsForCrew, statusWithCrew } from '#shared/agent-status/presentation/worker-crew'
import type { ThreadRecords } from './thread-sort'
import type { SidebarThread } from '../thread-record'

/** A state glyph, a failure that waits for usage to reset, the plain dot of a thread that is only unread, or one
 *  back from a snooze. */
export type ThreadMark = AgentListStatus | 'limited' | 'unread' | 'woke'

export function threadStarted(thread: SidebarThread): boolean {
  return Boolean(thread.latestEvent || thread.currentAgentState || thread.paneEntry)
}

export function threadAgentStatus(thread: SidebarThread): AgentListStatus | 'closed' | 'open' {
  if (thread.waitingWorkers) {
    return 'waiting'
  }
  if (thread.saved) {
    return 'closed'
  }
  return threadStarted(thread)
    ? statusWithCrew(activityThreadStatusId(thread), thread.crew)
    : 'open'
}

/** What a thread says about itself; a read finish and a closed thread say nothing. */
export function threadMark(thread: SidebarThread): ThreadMark | undefined {
  const state = threadAgentStatus(thread)
  if (state === 'closed' || state === 'open') {
    return thread.unread ? 'unread' : undefined
  }
  if (state === 'failed' && activityThreadHitUsageLimit(thread)) {
    return 'limited'
  }
  return state === 'idle' || (state === 'done' && !thread.unread)
    ? thread.unread
      ? 'unread'
      : undefined
    : state
}

/** The one mark a row has room for: news comes before background tasks and the user's own Stop.
 *  A turn that left workers running is not the end yet, so its finish waits for theirs. */
export function threadCornerMark(
  thread: SidebarThread,
  mark = threadMark(thread)
): ThreadMark | undefined {
  return thread.unread &&
    (!mark ||
      mark === 'done' ||
      (mark === 'monitoring' && !finishWaitsForCrew(mark, thread.crew)) ||
      mark === 'interrupted')
    ? 'unread'
    : mark
}

const rank = (mark: ThreadMark) =>
  mark === 'unread' || mark === 'woke'
    ? AGENT_LIST_STATUS_RANK.monitoring - 0.5
    : mark === 'limited'
      ? AGENT_LIST_STATUS_RANK.failed + 0.5
      : AGENT_LIST_STATUS_RANK[mark]

export function worstThreadMark(
  threads: readonly SidebarThread[],
  records: ThreadRecords | undefined
): ThreadMark | undefined {
  let worst: ThreadMark | undefined
  for (const thread of threads) {
    const mark =
      threadCornerMark(thread) ??
      (records?.get(thread.paneKey)?.wokeAt !== undefined ? 'woke' : undefined)
    if (mark && (!worst || rank(mark) < rank(worst))) {
      worst = mark
    }
  }
  return worst
}
