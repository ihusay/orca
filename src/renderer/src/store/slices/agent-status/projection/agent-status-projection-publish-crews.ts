import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import {
  hasUnsettledOrchestrationDispatch,
  isRestoredLineage
} from '#shared/agent-status/contracts/agent-status-types'
import {
  crewReader,
  sameCrew,
  type WorkerCrew
} from '#shared/agent-status/presentation/worker-crew'
import { agentRowOwnDotState } from '#shared/agent-row-dot-state'
import type { AgentStatusProjectionState } from './agent-status-projection-state'
import type { ProjectionRows } from './agent-status-projection-rows'
import { moveKey, noteRowChange } from './agent-status-projection-row-indexes'
import { EMPTY_KEYS } from './agent-status-projection-types'

function coordinatorOf(
  data: AgentStatusProjectionState,
  row: DashboardAgentRow | undefined
): string | undefined {
  const context = row?.entry.orchestration
  if (!row || !context || isRestoredLineage(context)) {
    return undefined
  }
  const [byHandle] = data.keysByHandle.get(context.parentTerminalHandle ?? '') ?? EMPTY_KEYS
  const parent = context.parentPaneKey ?? byHandle
  return parent === row.paneKey ? undefined : parent
}

/** Gives each coordinator's row its workers' state; returns the rows that changed. */
export function publishProjectionCrews(
  data: AgentStatusProjectionState,
  { prepared }: ProjectionRows
): ReadonlySet<string> {
  const stale = new Set<string>()
  for (const key of prepared.keys()) {
    const previous = data.coordinatorByWorker.get(key)
    const next = coordinatorOf(data, data.rows.get(key))
    moveKey(data.workersByCoordinator, key, previous, next)
    if (next) {
      data.coordinatorByWorker.set(key, next)
    } else {
      data.coordinatorByWorker.delete(key)
    }
    for (const start of [key, previous, next]) {
      for (let at = start; at && !stale.has(at); at = data.coordinatorByWorker.get(at)) {
        stale.add(at)
      }
    }
  }
  const crewOf = crewReader<DashboardAgentRow>({
    workersOf: (key) => data.workersByCoordinator.get(key) ?? EMPTY_KEYS,
    row: (key) => data.rows.get(key),
    statusOf: agentRowOwnDotState,
    settled: ({ entry }) => !hasUnsettledOrchestrationDispatch(entry.orchestration)
  })
  const changed = new Set<string>()
  let crews: Map<string, WorkerCrew> | undefined
  for (const key of stale) {
    const row = data.rows.get(key)
    const crew = row && crewOf(key)
    if (!sameCrew(data.crews.get(key), crew)) {
      crews ??= new Map(data.crews)
      if (crew) {
        crews.set(key, crew)
      } else {
        crews.delete(key)
      }
    }
    if (row && !sameCrew(row.crew, crew)) {
      data.rows.set(key, { ...row, crew })
      noteRowChange(data, data.ownerForSource.get(key) ?? row.tab.worktreeId, key)
      changed.add(key)
    }
  }
  if (crews) {
    data.crews = crews
    data.notices.add('crews')
  }
  return changed
}
