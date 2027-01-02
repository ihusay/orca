import { describe, expect, it } from 'vitest'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import {
  projectAgentStatusApiResponse,
  type AgentStatusApiState
} from './agent-status-api-projection'
import type { AgentDispatches } from './agent-status-api-workers'

const NOW = 1_000_000
const running = { dispatchStatus: 'dispatched' as const }

const row = (
  paneKey: string,
  state: RuntimeWorktreeAgentRow['state'],
  more: Partial<RuntimeWorktreeAgentRow> = {}
): RuntimeWorktreeAgentRow => ({
  paneKey,
  parentPaneKey: null,
  state,
  agentType: 'claude',
  prompt: '',
  taskTitle: null,
  displayName: null,
  lastAssistantMessage: null,
  toolName: 'Bash',
  toolInput: null,
  interrupted: false,
  stateStartedAt: NOW,
  updatedAt: NOW,
  ...more
})

const worker = (
  paneKey: string,
  state: RuntimeWorktreeAgentRow['state'],
  more: Partial<RuntimeWorktreeAgentRow> = {}
): RuntimeWorktreeAgentRow => row(paneKey, state, { parentPaneKey: 'owner', ...more })

const ALL = new Set([
  'waiting',
  'blocked',
  'working',
  'failed',
  'interrupted',
  'done_unread',
  'done_read'
] as const)

/** Every agent in a workspace of its own. */
function send(
  rows: RuntimeWorktreeAgentRow[],
  dispatches: AgentDispatches = {},
  states?: ReadonlySet<AgentStatusApiState>
) {
  const ps = {
    worktrees: rows.map((agent) => ({
      worktreeId: agent.paneKey,
      repo: 'dora',
      displayName: '',
      agents: [agent]
    }))
  }
  return projectAgentStatusApiResponse(ps, { now: NOW, states, dispatches }).agents
}

function read(rows: RuntimeWorktreeAgentRow[], dispatches: AgentDispatches = {}) {
  const { status, workers, toolName } = send(rows, dispatches, ALL).find(
    ({ id }) => id === 'owner'
  )!
  return { status, workers, toolName }
}

/** What a screen that hides workers still shows, with the default states. */
const shown = (rows: RuntimeWorktreeAgentRow[], dispatches: AgentDispatches = {}) =>
  send(
    rows.map((agent) => ({ ...agent, ...reports(agent, dispatches) })),
    dispatches
  )
    .filter(({ isWorker }) => !isWorker)
    .map(({ id, status }) => `${id} ${status}`)
    .sort()

const reports = (agent: RuntimeWorktreeAgentRow, dispatches: AgentDispatches) =>
  (agent.parentPaneKey || dispatches[agent.paneKey]?.parentTerminalHandle) && !agent.restoredParent
    ? { reportsToCoordinator: true as const }
    : {}

describe('agent status API: workers in the status of the agent that dispatched them', () => {
  it('keeps a stopped agent running while a worker does, in any workspace', () => {
    expect(
      read([row('owner', 'done'), worker('a', 'working'), worker('b', 'done')], {
        a: running,
        b: { dispatchStatus: 'completed' }
      })
    ).toEqual({
      status: 'working',
      workers: { running: 1, total: 2, failed: 0 },
      // Its last tool is over.
      toolName: null
    })
  })

  it('speaks for itself again once no worker runs', () => {
    expect(
      read([row('owner', 'done'), worker('a', 'done')], { a: { dispatchStatus: 'completed' } })
    ).toEqual({ status: 'done_read', workers: null, toolName: null })
    expect(read([row('owner', 'done')])).toMatchObject({ status: 'done_read', workers: null })
  })

  it("passes on a worker's question, and keeps its own", () => {
    for (const own of ['done', 'working'] as const) {
      expect(read([row('owner', own), worker('a', 'blocked')], { a: running })).toMatchObject({
        status: 'waiting',
        workers: { running: 1, total: 1 }
      })
    }
    expect(read([row('owner', 'blocked'), worker('a', 'waiting')], { a: running })).toMatchObject({
      status: 'blocked',
      toolName: 'Bash'
    })
    // An approval still open after the worker's turn.
    expect(
      read([row('owner', 'done'), worker('a', 'done')], {
        a: { ...running, attention: { categories: ['approval'], requiresAction: true } }
      })
    ).toMatchObject({ status: 'waiting' })
  })

  it('keeps the tool its own approval is about', () => {
    const attention = { categories: ['approval' as const], requiresAction: true }
    expect(read([row('owner', 'working')], { owner: { attention } })).toMatchObject({
      status: 'waiting',
      toolName: 'Bash'
    })
  })

  it('keeps a failure or stop of its own, unless a worker asks', () => {
    const stopped = row('owner', 'done', { interrupted: true })
    expect(read([stopped, worker('a', 'working')], { a: running })).toMatchObject({
      status: 'interrupted',
      workers: { running: 1, total: 1 }
    })
    expect(read([stopped, worker('a', 'waiting')], { a: running })).toMatchObject({
      status: 'waiting'
    })
  })

  it('counts workers that failed, or whose task did', () => {
    const failure = {
      mainAgent: { state: 'done' as const, outcome: 'failure' as const, stateStartedAt: NOW }
    }
    const rows = [
      row('owner', 'done'),
      worker('a', 'working'),
      worker('b', 'done'),
      worker('c', 'done', failure)
    ]
    expect(read(rows, { a: running, b: { dispatchStatus: 'failed' }, c: running })).toMatchObject({
      status: 'working',
      workers: { running: 1, total: 3, failed: 2 }
    })
  })

  it('counts a worker that goes on after its task is over', () => {
    for (const [state, status] of [
      ['working', 'working'],
      ['waiting', 'waiting']
    ] as const) {
      const rows = [row('owner', 'done'), worker('a', state)]
      const dispatches = { a: { dispatchStatus: 'completed' as const } }
      expect(read(rows, dispatches)).toMatchObject({ status, workers: { running: 1, total: 1 } })
      // So its card doesn't come and go while it ends its turn.
      expect(shown(rows, dispatches)).toEqual([`owner ${status}`])
    }
  })

  it('leaves out workers of an earlier run', () => {
    expect(
      read([row('owner', 'done'), worker('a', 'working', { restoredParent: true })])
    ).toMatchObject({ status: 'done_read', workers: null })
  })

  it('finds a coordinator known by its terminal alone', () => {
    expect(
      read([row('owner', 'done', { address: 'term' }), row('a', 'working')], {
        a: { ...running, parentTerminalHandle: 'term' }
      })
    ).toMatchObject({ status: 'working', workers: { running: 1, total: 1 } })
  })

  it('counts workers at every depth on the topmost agent', () => {
    const rows = [
      row('owner', 'done', { stateStartedAt: 1 }),
      worker('a', 'done', { interrupted: true, stateStartedAt: 700 }),
      worker('b', 'working', { parentPaneKey: 'a', stateStartedAt: 500 }),
      worker('c', 'done', { parentPaneKey: 'a' })
    ]
    const dispatches = { a: running, b: running, c: { dispatchStatus: 'failed' as const } }
    expect(read(rows, dispatches)).toMatchObject({
      status: 'working',
      workers: { running: 1, total: 3, failed: 1 }
    })
    expect(send(rows, dispatches, ALL).find(({ id }) => id === 'owner')?.stateStartedAt).toBe(500)
    expect(shown(rows, dispatches)).toEqual(['owner working'])
    const asks = [...rows, worker('d', 'blocked', { parentPaneKey: 'b' })]
    expect(read(asks, dispatches)).toMatchObject({ status: 'waiting', workers: { running: 2 } })
  })

  it('lets agents that dispatched each other speak for themselves', () => {
    const circle = [
      row('owner', 'working', { parentPaneKey: 'a' }),
      worker('a', 'working'),
      worker('b', 'waiting', { parentPaneKey: 'a' })
    ]
    const dispatches = { owner: running, a: running, b: running }
    expect(read(circle, dispatches)).toMatchObject({ status: 'working', workers: null })
    expect(shown(circle, dispatches)).toEqual(['a working', 'b waiting', 'owner working'])
  })

  it("gives the worker's time, tool and read state with the worker's status", () => {
    const activity = {
      listed: true as const,
      status: 'done' as const,
      unread: true,
      clearable: true,
      sortAt: 1,
      title: ''
    }
    const owner = row('owner', 'done', { stateStartedAt: 1, activity })
    const first = (rows: RuntimeWorktreeAgentRow[]) =>
      send(rows, { a: running, b: running }, ALL).find(({ id }) => id === 'owner')
    expect(
      first([
        owner,
        worker('a', 'waiting', { stateStartedAt: 900 }),
        worker('b', 'working', { stateStartedAt: 500 })
      ])
    ).toMatchObject({ status: 'waiting', stateStartedAt: 900, unread: false })
    expect(first([owner, worker('a', 'working', { stateStartedAt: 500 })])).toMatchObject({
      status: 'working',
      stateStartedAt: 500,
      unread: false
    })
    expect(first([owner, worker('a', 'done')])).toMatchObject({
      status: 'done_unread',
      stateStartedAt: 1,
      unread: true
    })
    expect(read([row('owner', 'working'), worker('a', 'waiting')], { a: running })).toMatchObject({
      status: 'waiting',
      toolName: null
    })
  })

  it('shows a worker itself when nobody above it is on the screen', () => {
    const owner = row('owner', 'done')
    expect(shown([owner, worker('a', 'waiting')], { a: running })).toEqual(['owner waiting'])
    // Its coordinator has no row.
    expect(shown([worker('a', 'working')], { a: running })).toEqual(['a working'])
    // A worker that ended its turn then speaks for its own workers.
    for (const [state, status] of [
      ['working', 'working'],
      ['blocked', 'waiting']
    ] as const) {
      const rows = [worker('a', 'done'), worker('b', state, { parentPaneKey: 'a' })]
      expect(shown(rows, { a: running, b: running })).toEqual([`a ${status}`])
    }
    const approval = {
      ...running,
      attention: { categories: ['approval' as const], requiresAction: true }
    }
    expect(shown([worker('a', 'done')], { a: approval })).toEqual(['a waiting'])
    // Its coordinator is interrupted, which the default states leave out.
    const stopped = row('owner', 'done', { interrupted: true })
    expect(shown([stopped, worker('a', 'working')], { a: running })).toEqual(['a working'])
    expect(
      shown([stopped, worker('a', 'done'), worker('b', 'working', { parentPaneKey: 'a' })], {
        a: running,
        b: running
      })
    ).toEqual(['b working'])
    // A finish is for its coordinator alone.
    expect(shown([worker('a', 'done')], { a: running })).toEqual([])
  })
})
