import { describe, expect, it } from 'vitest'
import type { AgentListStatus } from './agent-list-status'
import { crewReader, statusWithCrew, workerCrew } from './worker-crew'

const crew = (...statuses: AgentListStatus[]) => workerCrew(statuses.map((status) => ({ status })))

describe('workerCrew', () => {
  it('counts what still runs out of every worker', () => {
    expect(crew('done', 'working', 'monitoring')).toEqual({
      running: 2,
      total: 3,
      failed: 0,
      needsYou: false
    })
  })

  it('counts a question as running and a failure as over', () => {
    expect(crew('failed', 'blocked', 'done')).toEqual({
      running: 1,
      total: 3,
      failed: 1,
      needsYou: true
    })
  })

  it('is gone once nothing runs', () => {
    expect(crew('done', 'failed', 'interrupted')).toBeUndefined()
    expect(crew()).toBeUndefined()
  })

  it('leaves a worker alone once its dispatch is over', () => {
    expect(workerCrew([{ status: 'working', settled: true }])).toBeUndefined()
  })
})

describe('statusWithCrew', () => {
  it.each<[AgentListStatus, AgentListStatus, AgentListStatus]>([
    ['done', 'working', 'monitoring'],
    ['idle', 'working', 'monitoring'],
    ['working', 'working', 'working'],
    ['failed', 'working', 'failed'],
    ['interrupted', 'working', 'interrupted'],
    ['done', 'permission', 'waiting'],
    ['working', 'waiting', 'waiting'],
    ['blocked', 'waiting', 'blocked'],
    ['done', 'done', 'done']
  ])('%s with a worker that is %s shows %s', (own, worker, shown) => {
    expect(statusWithCrew(own, crew(worker))).toBe(shown)
  })
})

describe('crewReader', () => {
  const read = (
    rows: Record<string, AgentListStatus>,
    workers: Record<string, string[]>,
    key: string
  ) =>
    crewReader<AgentListStatus>({
      workersOf: (at) => workers[at] ?? [],
      row: (at) => rows[at],
      statusOf: (status) => status,
      settled: () => false
    })(key)

  it('sees through a worker that waits for its own', () => {
    const rows = { top: 'done', middle: 'done', leaf: 'working' } as const
    expect(read(rows, { top: ['middle'], middle: ['leaf'] }, 'top')).toMatchObject({
      running: 1,
      total: 1
    })
  })

  it('does not let two agents keep each other running', () => {
    const rows = { a: 'done', b: 'done' } as const
    expect(read(rows, { a: ['b'], b: ['a'] }, 'a')).toBeUndefined()
  })
})
