import { errorMessage } from '#shared/errors/error-message'
import { unwrapRuntimeRpcResult } from '../../rpc/calls/runtime-rpc-result'
import { toRuntimeWorktreeSelector } from '../../rpc/targets/runtime-worktree-selector'
import { captureRuntimeEnvironmentCall } from '../identity/web-runtime-session-environment'
import { hostSessionTabIdsByLocalTabForWorktree } from '../identity/tracking-mappings'
import { reconcileWebRuntimeSessionTabs } from '../inventory/web-runtime-session-snapshot'

type HostTabAddress = { environmentId: string; worktreeId: string; hostTabId: string }

/** Whether the host took it. Never throws: the read that follows shows what the host kept. */
export async function requestHostTabPin(tab: HostTabAddress, isPinned: boolean): Promise<boolean> {
  const mapped = hostSessionTabIdsByLocalTabForWorktree(tab.environmentId, tab.worktreeId)
  // The host gave the tab another id meanwhile (a chat reopened): this pin was for the old one.
  if (mapped.size > 0 && ![...mapped.values()].includes(tab.hostTabId)) {
    return false
  }
  try {
    const response = await captureRuntimeEnvironmentCall(tab.environmentId)({
      method: 'session.tabs.setTabProps',
      params: {
        worktree: toRuntimeWorktreeSelector(tab.worktreeId),
        tabId: tab.hostTabId,
        isPinned
      },
      timeoutMs: 15_000
    })
    unwrapRuntimeRpcResult(response)
    return true
  } catch (error) {
    console.warn('[web-runtime-session] failed to set tab props:', errorMessage(error))
    return false
  }
}

/** One full read begun now; `beforeApply` runs only when its answer is about to be drawn. */
export async function readHostTabPins(
  tab: HostTabAddress,
  options: { isCurrent: () => boolean; beforeApply: () => void }
): Promise<void> {
  await reconcileWebRuntimeSessionTabs(tab.environmentId, tab.worktreeId, {
    afterCurrentInFlight: true,
    acceptCurrentSnapshot: true,
    ...options
  })
}
