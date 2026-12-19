import { describe, expect, it, vi } from 'vitest'
import type { AgentSessionConversationOutline } from '../../../../shared/agent-session/view/messages/agent-session-conversation-outline'
import {
  nameWithFallbackAgents,
  recentTurnsTranscript
} from './structured-chat-latest-title-runtime'

const outline = (
  entries: AgentSessionConversationOutline['entries']
): AgentSessionConversationOutline => ({
  sessionId: 's1',
  cursor: { epoch: 'e1', sequence: 100 },
  entries,
  omittedEntries: 0
})

describe('recentTurnsTranscript', () => {
  it('skips turns before the latest /clear', () => {
    const text = recentTurnsTranscript(
      outline([
        { itemId: 'a', sequence: 1, preview: 'old topic', imageCount: 0, reply: 'old reply' },
        { itemId: 'b', sequence: 20, preview: 'new topic', imageCount: 0, reply: 'new reply' }
      ]),
      { epoch: 'e1', sequence: 10 }
    )
    expect(text).toBe('User: new topic\n\nAssistant: new reply')
  })

  it('keeps a floor from another epoch from hiding anything', () => {
    const text = recentTurnsTranscript(
      outline([{ itemId: 'a', sequence: 1, preview: 'hi', imageCount: 0 }]),
      { epoch: 'other', sequence: 10 }
    )
    expect(text).toBe('User: hi')
  })

  it('folds steered messages into their turn so its reply appears once', () => {
    const text = recentTurnsTranscript(
      outline([
        { itemId: 'a', sequence: 1, preview: 'build it', imageCount: 0, reply: 'built' },
        {
          itemId: 'b',
          sequence: 2,
          preview: 'also test',
          imageCount: 0,
          turnKey: 'a',
          reply: 'built'
        }
      ]),
      null
    )
    expect(text).toBe('User: build it\n\nUser: also test\n\nAssistant: built')
  })
})

describe('nameWithFallbackAgents', () => {
  it('moves on to codex when claude fails to run', async () => {
    const attempt = vi.fn(async (agent: string) =>
      agent === 'claude' ? { error: 'claude: command not found' } : { name: 'From codex' }
    )
    await expect(nameWithFallbackAgents([], attempt)).resolves.toEqual({ name: 'From codex' })
    expect(attempt.mock.calls.map(([agent]) => agent)).toEqual(['claude', 'codex'])
  })

  it('never runs a disabled agent', async () => {
    const attempt = vi.fn(async (_agent: string) => ({ name: 'From codex' }))
    await nameWithFallbackAgents(['claude'], attempt)
    expect(attempt.mock.calls.map(([agent]) => agent)).toEqual(['codex'])
  })

  it('reports every agent that could not name the chat', async () => {
    const result = await nameWithFallbackAgents([], async (agent) =>
      agent === 'claude' ? 'unavailable' : { error: 'signed out' }
    )
    expect(result).toEqual({
      error: expect.stringMatching(/claude: not available.*codex: signed out/)
    })
  })

  it('stops when a run is canceled', async () => {
    const attempt = vi.fn(async (_agent: string) => null)
    await expect(nameWithFallbackAgents([], attempt)).resolves.toBeNull()
    expect(attempt).toHaveBeenCalledTimes(1)
  })
})
