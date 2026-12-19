import { useCallback, useEffect, useMemo } from 'react'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  useAppStateViewActive,
  useAppViewExternalStore
} from '@/store/retained-views/app-state-view'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '../session-ownership/structured-agent-session-owner'
import { getStructuredAgentSessionStatusFeed } from '../status/structured-agent-session-status-feed'

const noSubscription = () => () => {}

/** Whether the host that owns this tab's chat is generating a title for it right now. */
export function useStructuredChatTabRetitling(
  tab: Pick<Tab, 'entityId' | 'worktreeId' | 'executionHostId'> | undefined
): boolean {
  // Reactive: a tab restored before its host is known follows the owner once it resolves.
  const owner = useAppStoreFields(workspaceOwnerKeys, (state) =>
    tab ? structuredAgentSessionOwnerForTab(state, tab) : null
  )
  const sessionId = tab?.entityId
  const viewActive = useAppStateViewActive()
  const feed = useMemo(() => {
    const target = structuredAgentSessionTargetForHost(owner)
    return target && sessionId ? getStructuredAgentSessionStatusFeed(target) : null
  }, [owner, sessionId])
  useEffect(() => (viewActive ? feed?.activate() : undefined), [viewActive, feed])
  const subscribe = useCallback(
    (listener: () => void) =>
      feed && sessionId ? feed.subscribeSession(sessionId, listener) : noSubscription(),
    [feed, sessionId]
  )
  return useAppViewExternalStore(
    subscribe,
    () => (feed && sessionId ? feed.getNamingActive(sessionId) === true : false),
    () => false
  )
}
