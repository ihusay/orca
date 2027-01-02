import { useCallback } from 'react'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { formatMobileAgentTypeLabel } from '../../agents/mobile-tui-agents'
import { listedAgentVerdict } from '../../agents/agent-list-rows'
import { useSharedNowSnapshot } from '../../hooks/use-now'
import { resolveProgramStatusPresentation } from '#shared/program-status/presentation'
import { statusWithCrew } from '#shared/agent-status/presentation/worker-crew'
import { agentDotState, type AgentDotState } from '../agent-lineage/agent-row-display'
import { getWorktreeRowIdentity } from './worktree-host-row-identity'
import type { Worktree } from '../workspace-list/workspace-list-types'
import { simpleWorkspaceChatLines, untitledSessionLine } from './simple-row-chat-lines'

const SESSIONS_OPEN_PREFIX = 'sessions-open:'

/** Kept in the host's collapsed-group list, whose per-key write every paired phone build already has.
 *  Unlike the list's other keys, holding this one means open: a workspace starts on one session. */
export function workspaceSessionsOpenKey(row: Parameters<typeof getWorktreeRowIdentity>[0]) {
  return `${SESSIONS_OPEN_PREFIX}${getWorktreeRowIdentity(row)}`
}

export const isSessionsOpenKey = (key: string): boolean => key.startsWith(SESSIONS_OPEN_PREFIX)

/** A row's identity: another terminal in the same pane is another session. */
export const sessionRowKey = ({ paneKey, address }: RuntimeWorktreeAgentRow): string =>
  `${paneKey} ${address ?? ''}`

export function sessionDotState(agent: RuntimeWorktreeAgentRow, now: number): AgentDotState {
  // A block only the program reports (a sign-in, say) waits on the user whatever the turn's state.
  if (
    resolveProgramStatusPresentation({
      state: agent.state,
      programStatus: agent.programStatus,
      toolName: agent.toolName ?? undefined
    }).attention
  ) {
    return 'permission'
  }
  const verdict = listedAgentVerdict(agent)
  return verdict ? statusWithCrew(verdict.status, agent.crew) : agentDotState(agent, now)
}

/** The percentage a live program reports, 0 to 100. */
export function sessionProgress(agent: RuntimeWorktreeAgentRow): number | undefined {
  return resolveProgramStatusPresentation({
    state: agent.state,
    programStatus: agent.programStatus,
    toolName: agent.toolName ?? undefined
  }).progress
}

export const sessionStateDecays = (agent: RuntimeWorktreeAgentRow): boolean =>
  agent.state !== 'done' && !listedAgentVerdict(agent)

/** One session's state, redrawn only when the clock changes it; null for no session. */
export function useSessionDotState(
  agent: RuntimeWorktreeAgentRow | undefined
): AgentDotState | null {
  const select = useCallback((now: number) => (agent ? sessionDotState(agent, now) : null), [agent])
  return useSharedNowSnapshot(60_000, select, agent !== undefined && sessionStateDecays(agent))
}

/** A session's read mark, or its workspace's from a host that sends none per session. */
export function sessionUnread(item: Worktree, { activity }: RuntimeWorktreeAgentRow): boolean {
  return activity ? activity.unread === true : item.unread
}

/** Only a session its host lists a mark for, once it is not running. */
export const canSetSessionRead = (
  { activity }: RuntimeWorktreeAgentRow,
  dotState: AgentDotState
): boolean => activity?.listed === true && dotState !== 'working' && dotState !== 'monitoring'

export function sessionRowLines(
  agent: RuntimeWorktreeAgentRow,
  agentHost?: string
): {
  title: string
  detail: string | null
} {
  const { sessionTitle, latestPrompt } = simpleWorkspaceChatLines(agent, true, agentHost)
  return sessionTitle
    ? { title: sessionTitle, detail: latestPrompt }
    : {
        title: untitledSessionLine(agent) ?? formatMobileAgentTypeLabel(agent.agentType, agentHost),
        detail: null
      }
}
