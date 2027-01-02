import { agentListStatusNeedsYou, type AgentListStatus } from './agent-list-status'

/** The dispatched workers of one agent, while any of them still runs. */
export type WorkerCrew = Readonly<{
  /** Working, or waiting for the user. */
  running: number
  /** Every worker that still reports to the agent, finished ones included. */
  total: number
  failed: number
  needsYou: boolean
}>

export type CrewWorker = Readonly<{
  status: AgentListStatus
  /** Its dispatch is over, so whatever it does now is not for its coordinator. */
  settled?: boolean
}>

/** Undefined once nothing runs: the agent then speaks for itself again. */
export function workerCrew(workers: Iterable<CrewWorker>): WorkerCrew | undefined {
  let running = 0
  let total = 0
  let failed = 0
  let needsYou = false
  for (const { status, settled } of workers) {
    total++
    const asks = agentListStatusNeedsYou(status)
    if (!settled && (asks || status === 'working' || status === 'monitoring')) {
      running++
      needsYou ||= asks
    } else if (status === 'failed') {
      failed++
    }
  }
  return running ? { running, total, failed, needsYou } : undefined
}

/** An agent whose own turn is over still waits for its workers, and their questions are its questions. */
export function statusWithCrew(
  status: AgentListStatus,
  crew: WorkerCrew | undefined
): AgentListStatus {
  if (!crew) {
    return status
  }
  if (crew.needsYou) {
    return agentListStatusNeedsYou(status) ? status : 'waiting'
  }
  return status === 'done' || status === 'idle' ? 'monitoring' : status
}

/** Its finish is not news yet: it goes on once its workers are done. `status` is the merged one. */
export function finishWaitsForCrew(status: AgentListStatus, crew: WorkerCrew | undefined): boolean {
  return crew !== undefined && status === 'monitoring'
}

export function sameCrew(a: WorkerCrew | undefined, b: WorkerCrew | undefined): boolean {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.running === b.running &&
      a.total === b.total &&
      a.failed === b.failed &&
      a.needsYou === b.needsYou)
  )
}

/** Each agent's crew, from rows that name their coordinator. A worker waiting for its own workers runs too. */
export function crewReader<Row>(source: {
  workersOf: (key: string) => Iterable<string>
  row: (key: string) => Row | undefined
  /** What the row says by itself. */
  statusOf: (row: Row) => AgentListStatus
  settled: (row: Row) => boolean
}): (key: string) => WorkerCrew | undefined {
  const path = new Set<string>()
  const read = (key: string): WorkerCrew | undefined => {
    path.add(key)
    const workers: CrewWorker[] = []
    for (const worker of source.workersOf(key)) {
      const row = source.row(worker)
      // Agents that dispatched each other must not keep each other running.
      if (row && !path.has(worker)) {
        workers.push({
          status: statusWithCrew(source.statusOf(row), read(worker)),
          settled: source.settled(row)
        })
      }
    }
    path.delete(key)
    return workerCrew(workers)
  }
  return read
}
