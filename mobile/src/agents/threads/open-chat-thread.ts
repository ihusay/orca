import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { hostAgents, type AgentListInput, type AgentListRow } from '../agent-list-rows'

/** An open thread that is a chat: the only kind whose title Threads changes. Snoozed and Done threads can
 *  still have their tab, and a closed one counts as open until it is put aside. */
export function isOpenChatThread({ thread, place, entry, depth }: AgentListRow): boolean {
  return (
    depth === 0 &&
    thread !== undefined &&
    !thread.closed &&
    place === 'open' &&
    chatPaneKeySessionId(entry.agent.paneKey) !== null
  )
}

/** The row as its computer's list has it now; undefined once it has left. */
export function currentAgentRow(
  input: AgentListInput,
  { hostId, key }: AgentListRow
): AgentListRow | undefined {
  const { roots, threadsOnly } = hostAgents(input, hostId)
  return [...roots, ...threadsOnly].find((row) => row.key === key)
}
