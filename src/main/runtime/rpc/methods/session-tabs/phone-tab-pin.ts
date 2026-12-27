// What a phone may ask of session.tabs.setTabProps: pin or unpin one of its own terminal or chat tabs.
import type { RpcContext } from '../../core'
import type { SessionTabTarget } from './session-tab-target'

type TabPropsRequest = {
  person?: unknown
  color?: unknown
  isPinned?: boolean
  viewMode?: unknown
  customTitle?: unknown
}

function refuse(code: 'invalid_params' | 'capability_unsupported'): never {
  throw Object.assign(new Error(code), { code })
}

export function assertPhonePinOnly(
  params: TabPropsRequest,
  context: Pick<RpcContext, 'callerScope'>
): void {
  if (context.callerScope?.kind === 'bot-share') {
    refuse('capability_unsupported')
  }
  const { person, color, viewMode, customTitle } = params
  // A null clears a prop, so it counts as asking for one.
  if (
    params.isPinned === undefined ||
    [person, color, viewMode, customTitle].some((value) => value !== undefined)
  ) {
    refuse('invalid_params')
  }
}

export async function assertPhonePinnableTab(
  target: SessionTabTarget,
  tabId: string
): Promise<void> {
  const { tabs } = await target.list()
  const pinnable = tabs.some(
    (tab) =>
      (tab.type === 'terminal' && (tab.id === tabId || tab.parentTabId === tabId)) ||
      (tab.type === 'agent-session' && tab.id === tabId)
  )
  if (!pinnable) {
    refuse('invalid_params')
  }
}
