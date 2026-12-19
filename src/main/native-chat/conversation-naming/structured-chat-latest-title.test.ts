import { describe, expect, it, vi } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import {
  AGENT_SESSION_RECORD_SCHEMA_VERSION,
  type AgentSessionRecord
} from '#shared/agent-session/lifecycle/agent-session-record'
import { renderConversationNamePrompt } from '#shared/source-control/ai/generation/conversation-name-generation'
import { createStructuredChatLatestTitle } from './structured-chat-latest-title'
import type {
  StructuredChatNameGeneration,
  StructuredChatNamingDeps
} from './structured-chat-naming-types'

const baseRecord: AgentSessionRecord = {
  schemaVersion: AGENT_SESSION_RECORD_SCHEMA_VERSION,
  sessionId: 's1',
  provider: 'codex',
  providerHandleChain: [],
  conversationName: 'Old name',
  conversationNameSource: 'user',
  providerContextBoundary: { operationId: 'ctx-1', afterFence: 1, clearedAt: 1 },
  accountHome: { variable: 'CODEX_HOME', path: '/tmp/codex' },
  location: {
    executionHostId: LOCAL_EXECUTION_HOST_ID,
    wslDistro: null,
    workspaceId: 'w1',
    workspaceKind: 'git-worktree'
  },
  lease: {
    sessionId: 's1',
    runtimeKind: 'native',
    runtimeFence: 1,
    handoffStage: null,
    provenHandleLinkId: null,
    ownerProcess: null,
    reservedSpawnToken: null,
    leaseDeadlineAt: 0,
    lastRenewedAt: 0,
    handoffOperationId: null,
    claimKeyId: 'k1',
    claimStatus: 'released',
    unreconciled: false,
    deathEvidence: null
  },
  createdAt: 1,
  updatedAt: 1
}

function setup(
  generate: () => Promise<StructuredChatNameGeneration>,
  deps: Pick<StructuredChatNamingDeps, 'isBotHomeChat'> = {}
) {
  let record: AgentSessionRecord = baseRecord
  let renames = 0
  const setUserConversationName = vi.fn(async () => ({
    record: { ...record, conversationName: 'Fix login bug' },
    applied: true,
    changed: true
  }))
  const compareAndSetConversationName = vi.fn(async () => null)
  const store: NonNullable<ReturnType<StructuredChatNamingDeps['getStore']>> = {
    getRecord: () => record,
    compareAndSetConversationName,
    setUserConversationName,
    userNameVersion: () => renames
  }
  const hooks = { refresh: vi.fn(), warn: vi.fn(), applied: vi.fn() }
  const latest = createStructuredChatLatestTitle(
    {
      getStore: () => store,
      readRecentTurns: async () => 'User: fix the login bug\n\nAssistant: patched auth.ts',
      readJournalFirstPrompt: async () => 'first prompt',
      generate: vi.fn(generate),
      ...deps
    },
    hooks
  )
  return {
    latest,
    setUserConversationName,
    hooks,
    change: (next: Partial<AgentSessionRecord>) => {
      record = { ...record, ...next }
    },
    rename: (conversationName: string) => {
      record = { ...record, conversationName }
      renames += 1
    }
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('createStructuredChatLatestTitle', () => {
  it('saves the generated title only while the chat is still as it was asked', async () => {
    const { latest, setUserConversationName, hooks } = setup(async () => ({
      name: 'Fix login bug'
    }))
    const outcome = latest.regenerate('s1')
    expect(latest.active()).toEqual(['s1'])
    await expect(outcome).resolves.toEqual({ name: 'Fix login bug' })
    expect(setUserConversationName).toHaveBeenCalledWith('s1', 'Fix login bug', 'rename', {
      expectedName: 'Old name',
      expectedNameSource: 'user',
      contextId: 'ctx-1',
      userNameVersion: 0
    })
    expect(hooks.applied).toHaveBeenCalledWith('s1')
    expect(latest.active()).toEqual([])
  })

  it('drops a result after /clear and stops showing the run as active', async () => {
    let finish: (value: StructuredChatNameGeneration) => void = () => {}
    const { latest, setUserConversationName, change } = setup(
      () => new Promise((resolve) => (finish = resolve))
    )
    const outcome = latest.regenerate('s1')
    await settle()
    change({ providerContextBoundary: { operationId: 'ctx-2', afterFence: 2, clearedAt: 2 } })
    expect(latest.active()).toEqual([])
    finish({ name: 'Stale title' })
    await expect(outcome).resolves.toMatchObject({ error: expect.stringContaining('renamed') })
    expect(setUserConversationName).not.toHaveBeenCalled()
  })

  it('drops a result after a manual rename, even one put back', async () => {
    let finish: (value: StructuredChatNameGeneration) => void = () => {}
    const { latest, setUserConversationName, rename } = setup(
      () => new Promise((resolve) => (finish = resolve))
    )
    const outcome = latest.regenerate('s1')
    await settle()
    rename('My own name')
    rename('Old name')
    finish({ name: 'Stale title' })
    await expect(outcome).resolves.toMatchObject({ error: expect.any(String) })
    expect(setUserConversationName).not.toHaveBeenCalled()
  })

  it("keeps a bot's Home name", async () => {
    const { latest, setUserConversationName } = setup(async () => ({ name: 'Fix login bug' }), {
      isBotHomeChat: () => true
    })
    await expect(latest.regenerate('s1')).resolves.toMatchObject({
      error: expect.stringContaining('Home')
    })
    expect(setUserConversationName).not.toHaveBeenCalled()
  })

  it('answers why no title came', async () => {
    const missing = setup(async () => null)
    await expect(missing.latest.regenerate('s1')).resolves.toMatchObject({
      error: expect.stringContaining('No chat-name agent')
    })
    const failed = setup(async () => ({ error: 'boom' }))
    await expect(failed.latest.regenerate('s1')).resolves.toEqual({ error: 'boom' })
    const thrown = setup(async () => {
      throw new Error('outline read failed')
    })
    await expect(thrown.latest.regenerate('s1')).resolves.toEqual({
      error: 'outline read failed'
    })
    expect(thrown.hooks.warn).toHaveBeenCalled()
  })

  it('joins a running retitle instead of starting another', async () => {
    const { latest } = setup(async () => ({ name: 'Fix login bug' }))
    expect(latest.regenerate('s1')).toBe(latest.regenerate('s1'))
  })

  it('opens the latest-conversation prompt with its own text-task opening', () => {
    const prompt = renderConversationNamePrompt({ firstPrompt: 'User: hi', recent: true }, {})
    expect(prompt.startsWith('Name this chat from its latest conversation.')).toBe(true)
    expect(prompt).toContain('Latest conversation (oldest first):\nUser: hi')
    expect(prompt).not.toContain('First request:')
  })
})
