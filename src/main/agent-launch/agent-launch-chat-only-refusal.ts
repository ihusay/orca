import { isChatOnlyAgent } from '../../shared/agent-launch/catalog/chat-only-agents'
import type { AgentLaunchModeReceipt } from '../../shared/agent-launch/contracts/agent-launch-intent'
import { formatAgentTypeLabel } from '../../shared/agent-status/presentation/agent-type-label'
import { AgentLaunchSurfaceUnavailableError } from './agent-launch-surface-refusal'

/** A chat-only agent is refused wherever another agent's launch would settle on a terminal. */
export function refuseTerminalForChatOnly(
  agent: string | undefined,
  receipt: AgentLaunchModeReceipt
): AgentLaunchModeReceipt {
  if (receipt.mode !== 'terminal' || !isChatOnlyAgent(agent)) {
    return receipt
  }
  const why =
    receipt.reason === 'requested' || receipt.reason === 'user_default'
      ? 'it has no terminal form'
      : 'no chat can open here'
  throw new AgentLaunchSurfaceUnavailableError(
    `${formatAgentTypeLabel(agent)} runs only as a chat in Orca, and ${why}.`,
    receipt.reason
  )
}

/** Rejects direct terminal creation or fallback for chat-only agents (typed shell commands still run). */
export function assertNotChatOnlyTerminalAgent(agent: string | undefined): void {
  if (isChatOnlyAgent(agent)) {
    throw new AgentLaunchSurfaceUnavailableError(
      `Agent ${agent} runs only as a chat in Orca, not in a terminal.`
    )
  }
}
