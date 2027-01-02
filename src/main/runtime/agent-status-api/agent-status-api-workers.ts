import type { AgentStatusOrchestrationContext } from '#shared/agent-status/contracts/agent-status-types'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import type { AgentStatusApiState } from './agent-status-api-projection'

export type AgentDispatches = Readonly<
  Record<
    string,
    Pick<AgentStatusOrchestrationContext, 'dispatchStatus' | 'attention' | 'parentTerminalHandle'>
  >
>

export type WorkerCount = { running: number; total: number; failed: number }

type WithWorkers = {
  /** What it says itself, an open approval included. */
  own: AgentStatusApiState
  status: AgentStatusApiState
  /** When `status` began: the worker's own time where a worker gave it. */
  since: number
  workers: WorkerCount | null
  isWorker: boolean
}

const needsYou = (status: AgentStatusApiState): boolean =>
  status === 'waiting' || status === 'blocked'

const runs = (status: AgentStatusApiState): boolean =>
  status === 'working' || status === 'monitoring'

/** Each agent's status with that of every worker below it, at any depth and in any workspace. The topmost agent
 *  speaks for them all, so a status screen can hide the workers. */
export function readAgentWorkers(
  rows: readonly RuntimeWorktreeAgentRow[],
  options: {
    dispatches?: AgentDispatches
    ownStatus: (row: RuntimeWorktreeAgentRow) => AgentStatusApiState
    isSent: (status: AgentStatusApiState) => boolean
  }
): (row: RuntimeWorktreeAgentRow) => WithWorkers {
  const { dispatches = {}, isSent } = options
  const readOwn = (row: RuntimeWorktreeAgentRow): AgentStatusApiState => {
    const own = options.ownStatus(row)
    // An approval can outlast the turn that asked for it.
    const approval = dispatches[row.paneKey]?.attention?.categories.includes('approval')
    return approval && !needsYou(own) ? 'waiting' : own
  }
  const ownStatuses = new Map(rows.map((row) => [row.paneKey, readOwn(row)]))
  const ownStatus = (row: RuntimeWorktreeAgentRow) => ownStatuses.get(row.paneKey) ?? readOwn(row)
  const { workersBelow, topOf } = readDispatchTree(rows, dispatches)

  const merge = (row: RuntimeWorktreeAgentRow): Omit<WithWorkers, 'isWorker'> => {
    const own = ownStatus(row)
    const below = workersBelow(row).map((worker) => ({ worker, status: ownStatus(worker) }))
    const asking = below.filter(({ status }) => needsYou(status))
    const running = below.filter(({ status }) => runs(status))
    const ownResult = { own, status: own, since: row.stateStartedAt }
    if (!asking.length && !running.length) {
      return { ...ownResult, workers: null }
    }
    const failed = below.filter(({ worker, status }) => {
      const dispatch = dispatches[worker.paneKey]?.dispatchStatus
      const hasFailed =
        status === 'failed' || dispatch === 'failed' || dispatch === 'circuit_broken'
      return hasFailed && !needsYou(status) && !runs(status)
    })
    const workers = {
      running: asking.length + running.length,
      total: below.length,
      failed: failed.length
    }
    const earliest = (of: typeof below): number =>
      Math.min(...of.map(({ worker }) => worker.stateStartedAt))
    if (!needsYou(own) && asking.length) {
      return { own, status: 'waiting', since: earliest(asking), workers }
    }
    if (needsYou(own) || own === 'working' || own === 'failed' || own === 'interrupted') {
      return { ...ownResult, workers }
    }
    return { own, status: 'working', since: earliest(running), workers }
  }

  const merged = new Map(rows.map((row) => [row.paneKey, merge(row)]))
  return (row) => {
    const result = merged.get(row.paneKey) ?? merge(row)
    const top = topOf(row)
    const topStatus = top && merged.get(top.paneKey)?.status
    // With nobody above it on the screen, a worker speaks for itself, and for those below it.
    const isSpokenFor = topStatus !== undefined && isSent(topStatus)
    const { own, workers } = result
    const isOpen = needsYou(own) || runs(own) || own === 'failed' || (!top && workers !== null)
    return { ...result, isWorker: row.reportsToCoordinator === true && (!isOpen || isSpokenFor) }
  }
}

function readDispatchTree(
  rows: readonly RuntimeWorktreeAgentRow[],
  dispatches: AgentDispatches
): {
  workersBelow: (row: RuntimeWorktreeAgentRow) => RuntimeWorktreeAgentRow[]
  topOf: (row: RuntimeWorktreeAgentRow) => RuntimeWorktreeAgentRow | undefined
} {
  const byPane = new Map(rows.map((row) => [row.paneKey, row]))
  const byAddress = new Map(rows.map((row) => [row.address, row]))
  const coordinatorOf = (row: RuntimeWorktreeAgentRow): RuntimeWorktreeAgentRow | undefined => {
    // One from an earlier run is only listed under it.
    if (row.restoredParent) {
      return undefined
    }
    // A terminal coordinator can be known by its handle alone.
    const handle = dispatches[row.paneKey]?.parentTerminalHandle
    return byPane.get(row.parentPaneKey ?? '') ?? (handle ? byAddress.get(handle) : undefined)
  }
  const workersOf = new Map<string, RuntimeWorktreeAgentRow[]>()
  const tops = new Map<string, RuntimeWorktreeAgentRow>()
  for (const row of rows) {
    const above = new Set<RuntimeWorktreeAgentRow>()
    let top: RuntimeWorktreeAgentRow | undefined
    let next = coordinatorOf(row)
    while (next && next !== row && !above.has(next)) {
      above.add(next)
      top = next
      next = coordinatorOf(next)
    }
    // Agents that dispatched each other have no top, and each speaks for itself.
    if (!top || next) {
      continue
    }
    tops.set(row.paneKey, top)
    for (const { paneKey } of above) {
      const workers = workersOf.get(paneKey)
      if (workers) {
        workers.push(row)
      } else {
        workersOf.set(paneKey, [row])
      }
    }
  }
  return {
    workersBelow: ({ paneKey }) => workersOf.get(paneKey) ?? [],
    topOf: ({ paneKey }) => tops.get(paneKey)
  }
}
