import type { AppState } from '../../types'
import type { TabContentType } from '#shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '#shared/workspace-layout/terminal-tab-types'
import { findTabAndWorktree } from './tab-group-state'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { hostTabForPin, sendHostTabPin } from '@/runtime/web-session-tabs-sync/pins/host-tab-pins'
import { locateTerminalTab } from '../../terminals/ownership/terminal-tab-location'
import { replaceTabBuckets } from '../../record-transitions/keyed-record-transitions'

/** Mirror host-tracked fields onto terminal rows: reconciliation derives unified fields there and recovery reads row ownership, so unified-only writes revert or remount hidden chat. */
export function patchTerminalTabRow(
  tabsByWorktree: Record<string, TerminalTab[]>,
  tabId: string,
  patch: Partial<Pick<TerminalTab, 'isPinned' | 'viewMode'>>
): Partial<Pick<AppState, 'tabsByWorktree'>> {
  const location = locateTerminalTab(tabsByWorktree, tabId)
  if (!location) {
    return {}
  }
  const nextTabs = tabsByWorktree[location.worktreeId].slice()
  nextTabs[location.index] = { ...location.tab, ...patch }
  return { tabsByWorktree: replaceTabBuckets(tabsByWorktree, [[location.worktreeId, nextTabs]]) }
}

// Other tab kinds backed by a host session.tabs row (virtual views like room/git-graph have none and return tab_not_found).
const HOST_DOCUMENT_CONTENT_TYPES: ReadonlySet<TabContentType> = new Set([
  'browser',
  'editor',
  'diff'
])

/** Sends a tab's pin to its host, which other clients follow. For a terminal or chat, `draw` shows the
 *  host's own pin when it kept another. */
export function mirrorTabPinnedToHost(
  state: AppState,
  tabId: string,
  isPinned: boolean,
  was: boolean,
  draw: (isPinned: boolean) => void
): void {
  const found = findTabAndWorktree(state.unifiedTabsByWorktree, tabId)
  if (!found) {
    return
  }
  const { worktreeId } = found
  const environmentId = runtimeEnvironmentIdOrLocalUnlessTwin(state, worktreeId)
  if (HOST_DOCUMENT_CONTENT_TYPES.has(found.tab.contentType) && environmentId) {
    void import('@/runtime/hosted-terminals/actions/web-runtime-tab-properties').then(
      ({ setWebRuntimeTabProps }) => setWebRuntimeTabProps({ worktreeId, tabId, isPinned })
    )
    return
  }
  const isChat = found.tab.contentType === 'agent-session'
  if (!isChat && found.tab.contentType !== 'terminal') {
    return
  }
  const hostTabNow = () =>
    environmentId ? hostTabForPin({ environmentId, worktreeId, tabId, isChat }) : null
  const hostTab = hostTabNow()
  if (hostTab) {
    sendHostTabPin(hostTab, isPinned, was, (hostPinned) => {
      // A chat reopened under this local id is another tab at its host.
      if (hostTabNow()?.hostTabId === hostTab.hostTabId) {
        draw(hostPinned)
      }
    })
  }
}

// Mirror only action-originated viewMode changes; applying host snapshots must not echo RPCs.
export function mirrorTabViewModeToHost(
  state: AppState,
  tabId: string,
  viewMode: 'terminal' | 'chat'
): void {
  const found = findTabAndWorktree(state.unifiedTabsByWorktree, tabId)
  // Only terminal viewMode persists host-side; other kinds need no RPC.
  if (
    !found ||
    found.tab.contentType !== 'terminal' ||
    !runtimeEnvironmentIdOrLocalUnlessTwin(state, found.worktreeId)
  ) {
    return
  }
  const worktreeId = found.worktreeId
  void import('@/runtime/hosted-terminals/actions/web-runtime-tab-properties').then(
    ({ setWebRuntimeTabProps }) => setWebRuntimeTabProps({ worktreeId, tabId, viewMode })
  )
}
