import { useCallback, useState } from 'react'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { useHostMutation, type HostMutationPhase } from '../../query/host-mutation'
import {
  captureChatRenameBaseline,
  chatRename,
  terminalRename
} from '../../session/tabs/mobile-session-rename-mutations'
import { regenerateChatTitle } from '../../session/tabs/regenerate-chat-title'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { rpcClientForExecutionHost } from '../../worktree/execution-hosts/execution-host-scoped-rpc-client'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

export type HostSessionTarget = {
  hostId: string | undefined
  row: Worktree
  agent: RuntimeWorktreeAgentRow
  /** Opened from the page's "More actions" button, which stands in for the row's swipes too. */
  swipes: boolean
}

/** The session whose long-press menu is open, and its title's writes, which outlive the menu. */
export function useHostSessionMenu({
  client,
  hostCapabilities,
  hostId,
  hidden,
  fetchWorktrees,
  readWorktreesNow,
  showToast
}: {
  client: RpcClient | null
  hostCapabilities: readonly string[]
  hostId: string | undefined
  hidden: boolean
  fetchWorktrees: (options?: { servers?: boolean }) => Promise<void>
  readWorktreesNow: (servers: boolean) => Promise<boolean>
  showToast: (message: string) => void
}) {
  const [target, setTarget] = useState<HostSessionTarget | null>(null)
  if (target && (hidden || target.hostId !== hostId)) {
    setTarget(null)
  }
  const chatRenameWrite = useHostMutation(chatRename, { hostId: hostId ?? '', client })
  const terminalRenameWrite = useHostMutation(terminalRename, { hostId: hostId ?? '', client })
  const { mutate: renameChat } = chatRenameWrite
  const { mutate: renameTerminal } = terminalRenameWrite
  const open = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) =>
      setTarget({ hostId, row, agent, swipes: false }),
    [hostId]
  )
  const openWithSwipes = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) =>
      setTarget({ hostId, row, agent, swipes: true }),
    [hostId]
  )
  const close = useCallback(() => setTarget(null), [])
  // A server's rows come from their own read, not the computer's.
  const readRow = useCallback(
    (row: Worktree) => void fetchWorktrees({ servers: row.hostId?.startsWith('runtime:') }),
    [fetchWorktrees]
  )
  /** Written at the session's owner. `ownerClient` reads the name it replaces. */
  const rename = useCallback(
    async (
      { row, agent }: HostSessionTarget,
      name: string,
      {
        ownerClient,
        ...options
      }: {
        ownerClient: RpcClient | null
        supportsExpectedName: boolean
        onPhase: (phase: HostMutationPhase) => void
      }
    ) => {
      const call = {
        // Re-routed per attempt: a reconnect replaces the host client under a lost reply.
        route: (hostClient: RpcClient) =>
          rpcClientForExecutionHost(hostClient, hostCapabilities, row.hostId),
        onPhase: options.onPhase
      }
      const sessionId = chatPaneKeySessionId(agent.paneKey)
      if (sessionId) {
        await renameChat(
          {
            sessionId,
            worktreeId: row.worktreeId,
            name,
            ...captureChatRenameBaseline(ownerClient, sessionId),
            supportsExpectedName: options.supportsExpectedName
          },
          call
        )
      } else if (agent.address) {
        await renameTerminal(
          { terminal: agent.address, title: name, worktreeId: row.worktreeId },
          call
        )
      }
      readRow(row)
    },
    [hostCapabilities, readRow, renameChat, renameTerminal]
  )
  const regenerateTitle = useCallback(
    async (ownerClient: RpcClient, row: Worktree, sessionId: string) => {
      await regenerateChatTitle(ownerClient, sessionId, showToast, async () => {
        await readWorktreesNow(row.hostId?.startsWith('runtime:') === true)
      })
    },
    [readWorktreesNow, showToast]
  )
  return {
    target,
    open,
    openWithSwipes,
    close,
    rename,
    regenerateTitle,
    renameBlocked: {
      chat: chatRenameWrite.blockedOffline,
      terminal: terminalRenameWrite.blockedOffline
    }
  }
}
