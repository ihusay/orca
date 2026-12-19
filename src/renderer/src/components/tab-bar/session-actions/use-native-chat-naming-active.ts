import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'

const noSubscription = () => () => {}

/** Whether the chat's host is generating a title for it right now (Regenerate Title or auto-naming). */
export function useNativeChatNamingActive(
  sessionId: string | undefined,
  worktreeId: string
): boolean {
  const feed = useMemo(() => {
    if (!sessionId) {
      return null
    }
    const state = useAppStore.getState()
    const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
      (candidate) => candidate.contentType === 'agent-session' && candidate.entityId === sessionId
    )
    const target = structuredAgentSessionTargetForTab(state, {
      worktreeId,
      executionHostId: tab?.executionHostId
    })
    return target ? getStructuredAgentSessionStatusFeed(target) : null
  }, [sessionId, worktreeId])
  useEffect(() => feed?.activate(), [feed])
  const subscribe = useCallback(
    (listener: () => void) =>
      feed && sessionId ? feed.subscribeSession(sessionId, listener) : noSubscription(),
    [feed, sessionId]
  )
  return useSyncExternalStore(
    subscribe,
    () => (sessionId ? feed?.getNamingActive(sessionId) === true : false),
    () => false
  )
}
