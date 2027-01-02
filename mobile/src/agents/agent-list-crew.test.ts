import { expect, it } from 'vitest'
import type { AgentListStatus } from '#shared/agent-status/presentation/agent-list-status'
import type { WorkerCrew } from '#shared/agent-status/presentation/worker-crew'
import {
  hostAgents,
  selectActiveAgents,
  selectWaitingAgents,
  type AgentListInput
} from './agent-list-rows'

function input(worker: AgentListStatus, crew?: WorkerCrew): AgentListInput {
  const agent = (paneKey: string, status: AgentListStatus, extra: object) => ({
    agent: {
      paneKey,
      parentPaneKey: null,
      state: 'done',
      prompt: '',
      stateStartedAt: 1,
      updatedAt: 1,
      activity: { listed: true, status, unread: false, clearable: false, sortAt: 1, title: '' },
      ...extra
    },
    workspaceName: 'w'
  })
  const verdict = agent('worker', worker, {}).agent.activity
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only these fields.
  return {
    hosts: [{ id: 'h' }],
    hostStates: { h: 'connected' },
    now: 2,
    worktreeInfo: {
      h: {
        agents: [
          agent('owner', 'done', { crew }),
          agent('worker', worker, {
            parentPaneKey: 'owner',
            activity: { ...verdict, childOf: 'owner' }
          })
        ]
      }
    }
  } as unknown as AgentListInput
}

const keys = (rows: readonly { entry: { agent: { paneKey: string } } }[]) =>
  rows.map((row) => row.entry.agent.paneKey)

it("shows a finished coordinator with its workers' state", () => {
  const running = { running: 1, total: 2, failed: 0, needsYou: false }
  expect(hostAgents(input('working', running), 'h').roots[0].dotState).toBe('monitoring')
  expect(hostAgents(input('done', undefined), 'h').roots[0].dotState).toBe('done')
})

it('lists one question once, on the worker that asks it', () => {
  const asking = input('waiting', { running: 1, total: 1, failed: 0, needsYou: true })
  expect(hostAgents(asking, 'h').roots[0].dotState).toBe('waiting')
  expect(keys(selectWaitingAgents(asking))).toEqual(['worker'])
  expect(keys(selectActiveAgents(asking))).toEqual(['worker'])
})
