import type { AgentListPublication } from '../../../../../shared/agent-status/presentation/agent-list-status'
import type { AgentStatusIpcPayload } from '../../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import {
  agentAttentionTurnAt,
  isAgentTurnUnread
} from '../../../../../shared/agent-status/presentation/agent-turn-unread'
import type { RuntimeMobileSessionTabsResult } from '../../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { sessionTabPaneKey } from '../../../../../shared/remote-runtime/session-graph/session-tab-pane-key'

type UnreadRuntime = {
  readAgentListPublication?: () => AgentListPublication | null
  readWindowlessReadMarks?: () => Readonly<Record<string, number>> | null
  readAgentStatusOfPanes?: (paneKeys: readonly string[]) => readonly AgentStatusIpcPayload[]
}

type Tab = RuntimeMobileSessionTabsResult['tabs'][number]

/** When an unread tab's turn landed; null when the tab is read. */
type UnreadAt = (tab: Tab) => number | null

/** The window's verdicts, or with no window the host's own read marks. */
function unreadSource(runtime: UnreadRuntime): UnreadAt | null {
  const verdicts = runtime.readAgentListPublication?.()?.verdicts
  if (verdicts) {
    return (tab) => {
      const paneKey = sessionTabPaneKey(tab)
      const verdict = paneKey ? verdicts[paneKey] : undefined
      return verdict?.listed === true && verdict.unread ? verdict.sortAt : null
    }
  }
  const marks = runtime.readWindowlessReadMarks?.()
  if (!marks) {
    return null
  }
  return (tab) => {
    const paneKey = sessionTabPaneKey(tab)
    if (!paneKey) {
      return null
    }
    let latest: AgentStatusIpcPayload | undefined
    for (const row of runtime.readAgentStatusOfPanes?.([paneKey]) ?? []) {
      if (!row.providerSessionOnly && (!latest || row.receivedAt > latest.receivedAt)) {
        latest = row
      }
    }
    return latest && isAgentTurnUnread(latest, marks[paneKey]) ? agentAttentionTurnAt(latest) : null
  }
}

function projectSessionTabUnread(
  snapshot: RuntimeMobileSessionTabsResult,
  unreadAt: UnreadAt | null
): RuntimeMobileSessionTabsResult {
  if (!unreadAt || !snapshot.tabs.some((tab) => unreadAt(tab) !== null)) {
    return snapshot
  }
  return {
    ...snapshot,
    tabs: snapshot.tabs.map((tab) => {
      const at = unreadAt(tab)
      return at === null ? tab : { ...tab, unread: true, ...(at > 0 ? { unreadAt: at } : {}) }
    })
  }
}

/** Phones mark each tab whose agent is unread. */
export function projectSessionTabUnreadForClient(
  runtime: UnreadRuntime,
  snapshot: RuntimeMobileSessionTabsResult,
  clientKind: 'mobile' | 'runtime' | undefined
): RuntimeMobileSessionTabsResult {
  return clientKind === 'mobile'
    ? projectSessionTabUnread(snapshot, unreadSource(runtime))
    : snapshot
}

/** The tabs a phone's frame marks unread, read straight from the source so an unchanged set costs no projection. */
export function sessionTabUnreadMarks(
  runtime: UnreadRuntime,
  snapshot: RuntimeMobileSessionTabsResult,
  clientKind: 'mobile' | 'runtime' | undefined
): string {
  const unreadAt = clientKind === 'mobile' ? unreadSource(runtime) : null
  if (!unreadAt) {
    return ''
  }
  const marks: string[] = []
  for (const tab of snapshot.tabs) {
    const at = unreadAt(tab)
    if (at !== null) {
      marks.push(`${tab.id}:${at}`)
    }
  }
  return marks.join('\n')
}

const paneKeysBySnapshot = new WeakMap<RuntimeMobileSessionTabsResult, ReadonlySet<string>>()

/** Whether a frame shows any of these panes; verdict changes elsewhere cannot move its marks. */
export function sessionTabsShowAnyPane(
  snapshot: RuntimeMobileSessionTabsResult,
  paneKeys: ReadonlySet<string>
): boolean {
  let shown = paneKeysBySnapshot.get(snapshot)
  if (!shown) {
    shown = new Set(snapshot.tabs.flatMap((tab) => sessionTabPaneKey(tab) ?? []))
    paneKeysBySnapshot.set(snapshot, shown)
  }
  for (const paneKey of paneKeys) {
    if (shown.has(paneKey)) {
      return true
    }
  }
  return false
}
