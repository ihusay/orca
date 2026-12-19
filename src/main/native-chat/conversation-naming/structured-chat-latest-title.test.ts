import { describe, expect, it, vi } from 'vitest'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import { buildConversationNamePrompt } from '../../../shared/source-control/ai/generation/conversation-name-generation'
import { createStructuredChatLatestTitle } from './structured-chat-latest-title'

const record = {
  sessionId: 's1',
  conversationName: 'Old name',
  conversationNameSource: 'user',
  location: { workspaceId: 'w1' }
} as unknown as AgentSessionRecord

function setup(generated: { name: string } | { error: string } | null) {
  const setUserConversationName = vi.fn(async () => ({ record, applied: true, changed: true }))
  const generate = vi.fn(async () => generated)
  const hooks = { refresh: vi.fn(), warn: vi.fn(), fail: vi.fn(), applied: vi.fn() }
  const latest = createStructuredChatLatestTitle(
    {
      getStore: () =>
        ({
          getRecord: () => record,
          compareAndSetConversationName: vi.fn(),
          setUserConversationName
        }) as never,
      readRecentTurns: async () => 'User: fix the login bug\n\nAssistant: patched auth.ts',
      readJournalFirstPrompt: async () => 'first prompt',
      generate
    },
    hooks
  )
  return { latest, generate, setUserConversationName, hooks }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('createStructuredChatLatestTitle', () => {
  it('names the chat from its latest turns and replaces a user-set name', async () => {
    const { latest, generate, setUserConversationName, hooks } = setup({ name: 'Fix login bug' })
    expect(latest.regenerate('s1')).toBe(true)
    expect(latest.active.has('s1')).toBe(true)
    await settle()
    expect(generate).toHaveBeenCalledWith(
      record,
      'User: fix the login bug\n\nAssistant: patched auth.ts',
      expect.any(Function),
      true
    )
    expect(setUserConversationName).toHaveBeenCalledWith('s1', 'Fix login bug', 'rename')
    expect(hooks.applied).toHaveBeenCalledWith('s1')
    expect(latest.active.has('s1')).toBe(false)
  })

  it('reports a generation failure without renaming', async () => {
    const { latest, setUserConversationName, hooks } = setup({ error: 'boom' })
    latest.regenerate('s1')
    await settle()
    expect(setUserConversationName).not.toHaveBeenCalled()
    expect(hooks.fail).toHaveBeenCalledWith(record, 'Old name', { error: 'boom' })
  })

  it('reports a missing naming agent instead of doing nothing', async () => {
    const { latest, setUserConversationName, hooks } = setup(null)
    latest.regenerate('s1')
    await settle()
    expect(setUserConversationName).not.toHaveBeenCalled()
    expect(hooks.fail).toHaveBeenCalledWith(
      record,
      'Old name',
      expect.objectContaining({ errorCode: 'noAgentAvailable' })
    )
  })

  it('labels the prompt as the latest conversation', () => {
    const prompt = buildConversationNamePrompt({ firstPrompt: 'User: hi', recent: true })
    expect(prompt).toContain('Latest conversation (oldest first):\nUser: hi')
    expect(prompt).not.toContain('First request:')
  })
})
