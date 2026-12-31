import { useCallback } from 'react'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { useHostMutation, type HostMutationPhase } from '../../query/host-mutation'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { rpcClientForExecutionHost } from '../../worktree/execution-hosts/execution-host-scoped-rpc-client'
import {
  captureChatRenameBaseline,
  chatRename,
  terminalRename
} from '../tabs/mobile-session-rename-mutations'
import { regenerateChatTitle } from '../tabs/regenerate-chat-title'
import type { SessionTitleSubject } from './session-title-subject'

/** Renames and regenerates session titles on one paired computer. `readTitle` resolves once the list has
 *  the computer's answer. */
export function useSessionTitleWrites({
  hostId,
  client,
  hostCapabilities,
  readTitle,
  showToast
}: {
  hostId: string | undefined
  client: RpcClient | null
  hostCapabilities: readonly string[]
  readTitle: (subject: SessionTitleSubject) => Promise<void>
  showToast: (message: string) => void
}) {
  const chatWrite = useHostMutation(chatRename, { hostId: hostId ?? '', client })
  const terminalWrite = useHostMutation(terminalRename, { hostId: hostId ?? '', client })
  const { mutate: renameChat } = chatWrite
  const { mutate: renameTerminal } = terminalWrite
  /** Written at the session's owner. `ownerClient` reads the name it replaces. */
  const rename = useCallback(
    async (
      subject: SessionTitleSubject,
      name: string,
      {
        ownerClient,
        supportsExpectedName,
        onPhase
      }: {
        ownerClient: RpcClient | null
        supportsExpectedName: boolean
        onPhase: (phase: HostMutationPhase) => void
      }
    ) => {
      const { agent, executionHost, worktreeId } = subject
      const call = {
        // Re-routed per attempt: a reconnect replaces the host client under a lost reply.
        route: (hostClient: RpcClient) =>
          rpcClientForExecutionHost(hostClient, hostCapabilities, executionHost),
        onPhase
      }
      const sessionId = chatPaneKeySessionId(agent.paneKey)
      if (sessionId) {
        await renameChat(
          {
            sessionId,
            worktreeId,
            name,
            ...captureChatRenameBaseline(ownerClient, sessionId),
            supportsExpectedName
          },
          call
        )
      } else if (agent.address) {
        await renameTerminal({ terminal: agent.address, title: name, worktreeId }, call)
      }
      void readTitle(subject)
    },
    [hostCapabilities, readTitle, renameChat, renameTerminal]
  )
  const regenerate = useCallback(
    async (ownerClient: RpcClient, subject: SessionTitleSubject) => {
      const sessionId = chatPaneKeySessionId(subject.agent.paneKey)
      if (sessionId) {
        await regenerateChatTitle(ownerClient, sessionId, showToast, () => readTitle(subject))
      }
    },
    [readTitle, showToast]
  )
  return {
    rename,
    regenerate,
    renameBlocked: { chat: chatWrite.blockedOffline, terminal: terminalWrite.blockedOffline }
  }
}

export type SessionTitleWrites = ReturnType<typeof useSessionTitleWrites>
