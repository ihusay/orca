import {
  AGENT_SESSION_PHONE_REGENERATE_TITLE_RUNTIME_CAPABILITY,
  AGENT_SESSION_PHONE_RENAME_RUNTIME_CAPABILITY,
  AGENT_SESSION_RENAME_EXPECTED_NAME_RUNTIME_CAPABILITY
} from '#shared/agent-session/capabilities/structured-agent-session-surface-capabilities'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { ConnectionState } from '../../transport/connection/connection-state'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { useWorkspaceServer } from '../../worktree/execution-hosts/workspace-server'
import type { SessionTitleSubject } from './session-title-subject'

/** Who owns a session's title, and what that owner takes from a phone. */
export function useSessionTitleOwner({
  client,
  connState,
  hostCapabilities,
  statusPending,
  subject
}: {
  /** The paired computer's own. */
  client: RpcClient | null
  connState: ConnectionState
  hostCapabilities: readonly string[]
  statusPending: boolean
  subject: Pick<SessionTitleSubject, 'executionHost' | 'agent'>
}) {
  const { routeHost, server } = useWorkspaceServer({
    client,
    connState,
    desktopCapabilities: hostCapabilities,
    executionHost: subject.executionHost
  })
  // A server's session is renamed by that server, and offered what that server takes from a phone.
  const owner =
    routeHost === undefined
      ? { client, live: connState === 'connected', capabilities: hostCapabilities }
      : {
          client: server?.client ?? null,
          live: server?.state === 'connected',
          capabilities: server?.gates.hostCapabilities ?? []
        }
  const ownerTakes = (capability: string) => owner.live && owner.capabilities.includes(capability)
  // The computer in between must let a phone's call through too.
  const takes = (capability: string) =>
    ownerTakes(capability) && (routeHost === undefined || hostCapabilities.includes(capability))
  const sessionId = chatPaneKeySessionId(subject.agent.paneKey)
  return {
    client: owner.client,
    live: owner.live,
    /** What it takes is still being read. */
    reading: owner.live && (routeHost ? server?.gates.statusPending === true : statusPending),
    /** Null for a terminal. */
    sessionId,
    takes,
    renames:
      owner.client !== null &&
      (sessionId
        ? takes(AGENT_SESSION_PHONE_RENAME_RUNTIME_CAPABILITY)
        : owner.live && subject.agent.address !== undefined),
    regenerates:
      owner.client !== null &&
      sessionId !== null &&
      takes(AGENT_SESSION_PHONE_REGENERATE_TITLE_RUNTIME_CAPABILITY),
    supportsExpectedName: ownerTakes(AGENT_SESSION_RENAME_EXPECTED_NAME_RUNTIME_CAPABILITY),
    serverName: server?.name?.trim() || null
  }
}

export type SessionTitleOwner = ReturnType<typeof useSessionTitleOwner>
