import type { RuntimeMobileSessionTabsSnapshot } from '#shared/remote-runtime/session-graph/runtime-session-contracts'
import type {
  RuntimeWorktreePsResult,
  RuntimeWorktreePsSummary
} from '#shared/worktree/catalog/runtime-worktree-contracts'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { readAgentSessionRecordStore } from '../../orchestration/addressing/session-lineage/structured-session-lineage'
import type { MobileSessionSnapshotsByWorktree } from '../../session-tabs/publication/mobile-session-snapshots-by-worktree'
import { isOwnerFiled } from '../../terminal/records/pty-audience'
import {
  agentTabOf,
  workspaceAgentTabs,
  workspaceAgentTabsFingerprint,
  type WorkspaceAgentTabs
} from './workspace-agent-tabs'

const FINGERPRINT_DELAY_MS = 50
const RESTORE_RETRY_MS = 30_000

export type WorktreeAgentTabsHost = {
  snapshots: MobileSessionSnapshotsByWorktree
  homeSessionId(worktreeId: string): string | null
  holdsTab(worktreeId: string, tabId: string): boolean
  /** Reads a workspace's saved tabs into `snapshots`; never waits on a terminal. */
  hydrate(worktreeId: string): void
  hasAuthoritativeWindow(): boolean
  /** Reads the saved chats' tabs back; `chatTabsRead` hears what came of it. */
  restoreChatTabs(): Promise<void>
  rowsChanged(): void
}

/** `worktree.ps` agents' tabs, and the notice that one opened, closed, moved or was pinned. */
export class WorktreeAgentTabs {
  private readonly fingerprints = new Map<string, string>()
  private readonly dirty = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | null = null
  /** Chats' tabs are read back after a start; until then a chat without one says nothing. */
  private chatTabsKnown = false
  private restoring = false
  private retry: ReturnType<typeof setTimeout> | null = null
  private wantedSinceRestore = false

  constructor(private readonly host: WorktreeAgentTabsHost) {
    host.snapshots.onRowsChanged = (worktreeId) => this.changed(worktreeId)
  }

  chatTabsRead(known: boolean): void {
    const became = known && !this.chatTabsKnown
    this.chatTabsKnown = known
    if (became) {
      this.host.rowsChanged()
    }
  }

  attach(page: RuntimeWorktreePsResult): RuntimeWorktreePsResult {
    return {
      ...page,
      worktrees: page.worktrees.map((summary) =>
        summary.agents.length > 0 && isOwnerFiled(summary.worktreeId)
          ? this.withTabs(summary)
          : summary
      )
    }
  }

  private withTabs(summary: RuntimeWorktreePsSummary): RuntimeWorktreePsSummary {
    const tabs = this.tabsOf(summary.worktreeId, true)
    const records = readAgentSessionRecordStore()
    let missingChatTab = false
    const agents = summary.agents.map((row) => {
      const sessionId = chatPaneKeySessionId(row.paneKey)
      const tab = tabs ? agentTabOf(tabs, row) : undefined
      missingChatTab ||= sessionId !== null && !tab
      const createdAt = sessionId ? records?.getRecord(sessionId)?.createdAt : undefined
      return {
        ...row,
        ...(tab ? { tab } : {}),
        ...(createdAt !== undefined ? { sessionCreatedAt: createdAt } : {})
      }
    })
    if (missingChatTab && !this.chatTabsKnown) {
      this.restoreChatTabs()
      return { ...summary, agents }
    }
    // Under a window, no rows means it has not told main yet; without one, that nothing is open.
    const known = tabs !== null || !this.host.hasAuthoritativeWindow()
    return { ...summary, agents, ...(known ? { agentsHaveTabOrder: true as const } : {}) }
  }

  private tabsOf(worktreeId: string, hydrate: boolean): WorkspaceAgentTabs | null {
    if (hydrate && !this.snapshotOf(worktreeId)) {
      this.host.hydrate(worktreeId)
    }
    const snapshot = this.snapshotOf(worktreeId)
    return snapshot
      ? workspaceAgentTabs(snapshot, {
          homeSessionId: this.host.homeSessionId(worktreeId),
          holdsTab: (tabId) => this.host.holdsTab(snapshot.worktree, tabId)
        })
      : null
  }

  /** A workspace's rows may be kept under another spelling of its id. */
  private snapshotOf(worktreeId: string): RuntimeMobileSessionTabsSnapshot | undefined {
    const { snapshots } = this.host
    const exact = snapshots.get(worktreeId)
    if (exact) {
      return exact
    }
    const [alias] = snapshots.worktreeIdsForIdentity(worktreeId)
    return alias === undefined ? undefined : snapshots.get(alias)
  }

  /** One read at a time; while the chats cannot be told, again every 30 s if anyone still asks. */
  private restoreChatTabs(): void {
    this.wantedSinceRestore = true
    if (this.restoring || this.retry) {
      return
    }
    this.restoring = true
    this.wantedSinceRestore = false
    void this.host
      .restoreChatTabs()
      .catch((error: unknown) =>
        console.warn('[runtime] reading chat tabs for the workspace list failed', error)
      )
      .finally(() => {
        this.restoring = false
        if (this.chatTabsKnown) {
          return
        }
        this.retry = setTimeout(() => {
          this.retry = null
          if (this.wantedSinceRestore && !this.chatTabsKnown) {
            this.restoreChatTabs()
          }
        }, RESTORE_RETRY_MS)
        this.retry.unref?.()
      })
  }

  /** `null`: every workspace. */
  private changed(worktreeId: string | null): void {
    for (const id of worktreeId === null ? this.fingerprints.keys() : [worktreeId]) {
      if (isOwnerFiled(id)) {
        this.dirty.add(id)
      }
    }
    if (this.dirty.size > 0 && !this.timer) {
      this.timer = setTimeout(() => this.compare(), FINGERPRINT_DELAY_MS)
      this.timer.unref?.()
    }
  }

  private compare(): void {
    this.timer = null
    let moved = false
    for (const id of this.dirty) {
      const tabs = this.host.snapshots.has(id) ? this.tabsOf(id, false) : null
      const next = tabs ? workspaceAgentTabsFingerprint(tabs) : undefined
      moved ||= next !== this.fingerprints.get(id)
      if (next === undefined) {
        this.fingerprints.delete(id)
      } else {
        this.fingerprints.set(id, next)
      }
    }
    this.dirty.clear()
    if (moved) {
      this.host.rowsChanged()
    }
  }
}
