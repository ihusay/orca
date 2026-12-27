import * as z from 'zod'
import { sessionTabPaneKey } from '#shared/remote-runtime/session-graph/session-tab-pane-key'
import {
  SESSION_TAB_CLOSE_FORCE_RUNTIME_CAPABILITY,
  SESSION_TABS_PHONE_PIN_RUNTIME_CAPABILITY
} from '#shared/remote-runtime/protocol/session-tabs-runtime-capabilities'
import { isPlainRecord } from '#shared/validation/plain-record'
import { isEquivalentPaneKey } from '#shared/workspace-layout/stable-pane-id'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { mobileSessionTabStatus } from '../../session/tabs/mobile-session-tab-rows'
import { sessionTabsListRead } from '../../session/tabs/mobile-session-tab-read-operations'
import { mobileSessionTabStopKind } from '../../session/tabs/mobile-session-tab-stop'
import { sessionTabClose } from '../../session/tabs/mobile-session-tab-write-operations'
import type { MobileSessionTab } from '../../session/tabs/mobile-session-tabs'
import {
  hostStatusProbe,
  readProbedHostCapabilities
} from '../../transport/connection/host-status-probe-operations'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { agentDotState } from '../../worktree/agent-lineage/agent-row-display'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

const tabsSchema = z.looseObject({ tabs: z.array(z.custom<MobileSessionTab>(isPlainRecord)) })

export type SessionStopKind = NonNullable<ReturnType<typeof mobileSessionTabStopKind>>

/** A session's tab as its owner lists it now, and what closing it would do. */
export type ListedSession = {
  tabId: string
  chat: boolean
  terminal?: string
  /** What an agent there is doing that closing would stop. */
  stops: SessionStopKind | null
  pinned: boolean
  /** One pane of a split: the others and the tab stay. */
  onePane: boolean
}

const moreUrgent = (a: SessionStopKind | null, b: SessionStopKind | null) =>
  a === 'waiting' || b === 'waiting' ? 'waiting' : (a ?? b)

/** The one tab showing this session; `gone` when it is not open, or another took its place. */
export async function findListedSession(
  owner: RpcClient,
  row: Worktree,
  agent: RuntimeWorktreeAgentRow,
  rowStops: SessionStopKind | null
): Promise<ListedSession | 'gone'> {
  const listed = sessionTabsListRead.interpret(
    await sessionTabsListRead.request(owner, { worktree: `id:${row.worktreeId}` })
  )
  const { tabs } = tabsSchema.parse(listed)
  const matches = tabs.filter((candidate) => {
    if (agent.tab) {
      return candidate.id === agent.tab.id
    }
    const key = sessionTabPaneKey(candidate)
    return key !== undefined && isEquivalentPaneKey(key, agent.paneKey)
  })
  const [tab] = matches
  if (!tab || matches.length > 1 || (tab.type !== 'terminal' && tab.type !== 'agent-session')) {
    return 'gone'
  }
  const paneKey = sessionTabPaneKey(tab)
  if (paneKey === undefined || !isEquivalentPaneKey(paneKey, agent.paneKey)) {
    return 'gone'
  }
  const terminal = tab.type === 'terminal' ? tab.terminal : null
  if (terminal && agent.address && terminal !== agent.address) {
    return 'gone'
  }
  const status = mobileSessionTabStatus(tab)
  return {
    tabId: tab.id,
    chat: tab.type === 'agent-session',
    ...(terminal ? { terminal } : {}),
    stops: moreUrgent(
      status ? mobileSessionTabStopKind(agentDotState(status, Date.now())) : null,
      rowStops
    ),
    pinned: (tab.hostPinned ?? tab.isPinned) === true,
    onePane:
      tab.type === 'terminal' &&
      tabs.some(
        (other) =>
          other.type === 'terminal' && other.parentTabId === tab.parentTabId && other.id !== tab.id
      )
  }
}

export const sameSession = (a: ListedSession, b: ListedSession): boolean =>
  a.tabId === b.tabId && a.terminal === b.terminal

export const closingAsks = ({ stops, pinned }: ListedSession): boolean => stops !== null || pinned

/** Whether closing it now would do something the user was not told when they said yes. */
export function exceedsAgreed(now: ListedSession, agreed: ListedSession): boolean {
  return (
    (now.pinned && (!agreed.pinned || (agreed.onePane && !now.onePane))) ||
    (now.stops !== agreed.stops && moreUrgent(now.stops, agreed.stops) === now.stops)
  )
}

/** Whether the session's owner closes a pinned tab the user agreed to close. */
export async function closesPinned(
  owner: RpcClient,
  session: ListedSession,
  ownCapabilities: readonly string[] | null
): Promise<boolean> {
  const capabilities =
    ownCapabilities ??
    readProbedHostCapabilities(await hostStatusProbe.request(owner, undefined)) ??
    []
  return capabilities.includes(
    session.chat
      ? SESSION_TABS_PHONE_PIN_RUNTIME_CAPABILITY
      : SESSION_TAB_CLOSE_FORCE_RUNTIME_CAPABILITY
  )
}

export async function closeListedSession(
  owner: RpcClient,
  row: Worktree,
  { tabId, terminal, chat }: ListedSession,
  agreedToPinned: boolean,
  force: boolean
): Promise<'closed' | 'pinned' | 'refused'> {
  const settled = await sessionTabClose.request(owner, {
    worktree: `id:${row.worktreeId}`,
    tabId,
    reason: 'user',
    ...(terminal ? { terminal } : chat ? {} : { noTerminal: true }),
    ...(agreedToPinned ? {} : { refusePinned: true }),
    ...(force ? { force: true } : {})
  })
  if (!settled.ok && settled.error.message.includes('terminal_tab_pinned')) {
    return 'pinned'
  }
  const reply = sessionTabClose.interpret(settled)
  return reply.accepted && !reply.value.refused ? 'closed' : 'refused'
}
