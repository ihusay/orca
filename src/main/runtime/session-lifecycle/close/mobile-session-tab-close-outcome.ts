import type { SessionTabCloseConsent } from '#shared/workspace-layout/client-views/session-tab-close'
import type { TabPerson } from '../../../bots/team-share/teammate-rules'
import type {
  RuntimeMobileSessionTabCloseResult,
  RuntimeMobileSessionTabsSnapshot,
  RuntimeSessionTabCloseReason
} from '#shared/remote-runtime/session-graph/runtime-session-contracts'
import type { RuntimePtyTabCloseAuthority } from '../../terminal/records/runtime-terminal-state-records'
import type { MainSurfacePublisher } from '../../terminal/surface/main-terminal-surface-publisher'
import type { ClientSessionTabSelectionStore } from '../../client/navigation/client-session-tab-selection'

export type MobileSessionTabCloseOptions = SessionTabCloseConsent & {
  /** Whom the close is for (rule 4, teammate-rules.ts): the caller's at an RPC handler, the host's
   *  for its own terminals. A teammate's in their own Home closes in their own list. */
  person: TabPerson
  reason?: RuntimeSessionTabCloseReason
  // COMPAT(session-tabs-clients): session.tabs clients' publication fence on closes; remove once no supported client (phone or older desktop) speaks session.tabs.
  expectedPublicationEpoch?: string
  /** Null: the caller saw a pane with no terminal, and one that came to it since refuses. */
  expectedTerminalHandle?: string | null
  clientNavigationId?: string
  localPtyTeardownOwnedExternally?: boolean
  expectedPtyCloseAuthority?: RuntimePtyTabCloseAuthority
  /** Refuse a pinned tab, chat or terminal, and one pane of it: the caller has not agreed to close one. */
  refusePinned?: boolean
}

// Tombstones hide tabs until activation; only proven host retirement may hide a still-published tab.

// Type-only brand adds no field to mixed-version RPC replies.
declare const mobileSessionTabCloseOutcomeBrand: unique symbol

// Require each close return site to choose an outcome constructor.
export type MobileSessionTabCloseOutcome = RuntimeMobileSessionTabCloseResult & {
  readonly [mobileSessionTabCloseOutcomeBrand]: never
}

type MobileSessionTabCloseRefusalReason = NonNullable<
  RuntimeMobileSessionTabCloseResult['refusalReason']
>

// Couple verified host retirement with its selection tombstone here to prevent drift.
export function committedMobileSessionTabClose(
  selections: Pick<ClientSessionTabSelectionStore, 'forgetTabs'>,
  worktreeId: string,
  closedTabIds: readonly string[]
): MobileSessionTabCloseOutcome {
  selections.forgetTabs(worktreeId, closedTabIds)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this constructor brands the outcome after committed retirement.
  return { closed: true, retirementConfirmed: true } as MobileSessionTabCloseOutcome
}

// Renderer notifications are unacknowledged and may be declined; delegated close must never tombstone.
export function delegatedMobileSessionTabClose(): MobileSessionTabCloseOutcome {
  return { closed: true } as MobileSessionTabCloseOutcome
}

// Refusal sites choose whether to restore a client's pruned mirror via snapshotRepublished.
export function refusedMobileSessionTabClose(
  refusalReason: MobileSessionTabCloseRefusalReason,
  options: { snapshotRepublished?: boolean } = {}
): MobileSessionTabCloseOutcome {
  return {
    closed: true,
    refused: true,
    refusalReason,
    ...(options.snapshotRepublished ? { snapshotRepublished: true as const } : {})
  } as MobileSessionTabCloseOutcome
}

type SessionTab = RuntimeMobileSessionTabsSnapshot['tabs'][number]

/** Whether the terminal a close expects still runs where it names. A user's pane close names that
 *  pane's own terminal; a tab close or lifecycle echo, any of the tab's. */
export function closeNamesLiveTerminal(
  snapshot: RuntimeMobileSessionTabsSnapshot,
  tab: SessionTab,
  tabId: string,
  options: MobileSessionTabCloseOptions,
  handleOf: (row: Extract<SessionTab, { type: 'terminal' }>) => string | null | undefined
): boolean {
  const exactPane = tab.id === tabId && (options.reason === undefined || options.reason === 'user')
  return (
    tab.type === 'terminal' &&
    snapshot.tabs.some(
      (candidate) =>
        candidate.type === 'terminal' &&
        candidate.parentTabId === tab.parentTabId &&
        (!exactPane || candidate.leafId === tab.leafId) &&
        (handleOf(candidate) ?? null) === options.expectedTerminalHandle
    )
  )
}

/** Throws for a pinned tab, or a pane of one, that the caller has not agreed to close; main's layout knows the pin first. */
export function refuseUnagreedPinnedClose(
  surfaces: Pick<MainSurfacePublisher, 'ownedTabOf'> | null,
  worktreeId: string,
  tab: Extract<SessionTab, { type: 'terminal' | 'agent-session' }>,
  options: MobileSessionTabCloseOptions
): void {
  const heldId = tab.type === 'terminal' ? tab.parentTabId : tab.id
  const held = surfaces?.ownedTabOf(worktreeId, heldId)
  if (options.refusePinned && !options.force && (held ?? tab).isPinned) {
    throw new Error('terminal_tab_pinned')
  }
}
