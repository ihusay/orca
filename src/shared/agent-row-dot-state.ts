import type { AgentDotState } from './agent-dot-state'
import type { AgentChildRowModel } from './agent-status/presentation/agent-child-row-model'
import { agentVerdictDisplayMark } from './agent-status/lifecycle/agent-main-agent-verdict'
import type {
  AgentStatusEntry,
  AgentWorkingMode
} from './agent-status/contracts/agent-status-types'
import type { AgentRowState } from './agent-status/presentation/agent-row-decay-state'
import { statusWithCrew, type WorkerCrew } from './agent-status/presentation/worker-crew'

/** Share row-state mapping across sidebar, dashboard and notes so new states cannot diverge. */
export function agentRowDotState(
  state: AgentRowState,
  workingMode?: AgentWorkingMode
): AgentDotState {
  switch (state) {
    case 'working':
      return workingMode === 'monitoring' ? 'monitoring' : 'working'
    case 'blocked':
    case 'waiting':
    case 'done':
    case 'idle':
    case 'unverifiable':
      return state
  }
  return 'idle'
}

type DotStateRow = {
  state: AgentRowState
  entry: Pick<AgentStatusEntry, 'state' | 'interrupted' | 'mainAgent' | 'workingMode'>
  childRow?: Pick<AgentChildRowModel, 'displayState'>
}

/** What a row shows: its own state, and its workers' while they run. */
export function agentRowDisplayDotState(agent: DotStateRow & { crew?: WorkerCrew }): AgentDotState {
  return statusWithCrew(agentRowOwnDotState(agent), agent.crew)
}

/** Use a child’s own verdict; otherwise prefer main-agent stop/failure, including failure while subagents still work. */
export function agentRowOwnDotState(agent: DotStateRow): AgentDotState {
  if (agent.childRow) {
    return agent.childRow.displayState
  }
  return (
    agentVerdictDisplayMark(agent.entry) ?? agentRowDotState(agent.state, agent.entry.workingMode)
  )
}
