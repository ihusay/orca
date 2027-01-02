import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import { agentRowDisplayDotState } from '#shared/agent-row-dot-state'
import type {
  AgentStatusOrchestrationContext,
  AgentStatusState
} from '#shared/agent-status/contracts/agent-status-types'

const NOW = Date.UTC(2027, 0, 2)
const pane = (tab: string) => `${tab}:22222222-2222-4222-8222-222222222222`
const owner = pane('owner')
const worker = pane('worker')

const projection = () => useAppStore.getState().agentStatusByPaneKey.projection
const shown = () => {
  const row = projection().row(owner)
  return row && agentRowDisplayDotState(row)
}

function report(tab: string, worktreeId: string, state: AgentStatusState): void {
  useAppStore
    .getState()
    .setAgentStatus(
      pane(tab),
      { state, prompt: 'hi', agentType: 'claude' },
      undefined,
      { updatedAt: NOW },
      { tabId: tab, worktreeId }
    )
}

function dispatch(dispatchStatus: AgentStatusOrchestrationContext['dispatchStatus']): void {
  useAppStore.getState().setRuntimeAgentOrchestrationByPaneKey({
    [worker]: { taskId: 't', dispatchId: 'd', dispatchStatus, parentPaneKey: owner }
  })
}

describe('worker crews', () => {
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    useAppStore.setState({
      tabsByWorktree: {
        'wt-a': [makeTab({ id: 'owner', worktreeId: 'wt-a' })],
        'wt-b': [makeTab({ id: 'worker', worktreeId: 'wt-b' })]
      }
    })
    report('owner', 'wt-a', 'done')
    report('worker', 'wt-b', 'working')
    dispatch('dispatched')
  })

  it("follows workers in another workspace on the coordinator's row", () => {
    expect(shown()).toBe('monitoring')
    expect(projection().crews().get(owner)).toMatchObject({ running: 1, total: 1 })
    expect(
      projection()
        .display.summary('wt-a')
        .map(({ state }) => state)
    ).toEqual(['monitoring'])

    const notified = vi.fn()
    const stop = projection().subscribe(`row\0${owner}`, notified)
    report('worker', 'wt-b', 'waiting')
    expect(shown()).toBe('waiting')
    expect(notified).toHaveBeenCalled()
    stop()

    report('worker', 'wt-b', 'done')
    expect(shown()).toBe('done')
    expect(projection().crews().size).toBe(0)
  })

  it("keeps the count through the coordinator's own updates", () => {
    report('owner', 'wt-a', 'working')
    expect(shown()).toBe('working')
    expect(projection().row(owner)?.crew).toMatchObject({ running: 1 })
    report('owner', 'wt-a', 'done')
    expect(shown()).toBe('monitoring')
  })

  it('lets go of a worker whose dispatch is over, or that is gone', () => {
    dispatch('completed')
    expect(shown()).toBe('done')
    dispatch('dispatched')
    expect(shown()).toBe('monitoring')
    useAppStore.getState().dropAgentStatus(worker)
    useAppStore.setState({
      tabsByWorktree: { 'wt-a': useAppStore.getState().tabsByWorktree['wt-a'] }
    })
    expect(shown()).toBe('done')
  })
})
