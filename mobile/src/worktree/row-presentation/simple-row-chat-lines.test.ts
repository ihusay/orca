import { expect, it } from 'vitest'
import { AGENT_SESSION_RESTART_CONTINUATION_MESSAGE } from '#shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { mountFixture } from '../../test-support/mount-fixture'
import { sessionsByRecency, simpleWorkspaceChatLines } from './simple-row-chat-lines'

const row = (fields: Partial<RuntimeWorktreeAgentRow>) =>
  mountFixture<RuntimeWorktreeAgentRow>({ paneKey: 'pane', agentType: 'claude', ...fields })
const lines = (conversationName: string, prompt: string) => {
  const { sessionTitle, latestPrompt } = simpleWorkspaceChatLines(
    row({ conversationName, prompt }),
    true
  )
  return [sessionTitle, latestPrompt]
}

it('leads with the session used last', () => {
  const rows = [row({ paneKey: 'old', updatedAt: 1 }), row({ paneKey: 'new', updatedAt: 2 })]
  expect(sessionsByRecency(rows).map(({ paneKey }) => paneKey)).toEqual(['new', 'old'])
})

it('shows a title and the last words a person wrote, never Orca’s own or the same line twice', () => {
  expect(lines('Fix login', 'also\n check **SSO**')).toEqual(['Fix login', 'also check SSO'])
  expect(lines('Fix login', 'Fix login')).toEqual([null, 'Fix login'])
  expect(lines('Claude', 'hello')).toEqual([null, 'hello'])
  expect(lines('Fix login', AGENT_SESSION_RESTART_CONTINUATION_MESSAGE)).toEqual([
    'Fix login',
    null
  ])
})
