import { describe, expect, it } from 'vitest'
import { decideAgentLaunchMode } from './agent-launch-mode'

describe('decideAgentLaunchMode', () => {
  it('refuses a chat the host can run but the client cannot show as a client limit, not a runtime one', () => {
    expect(() =>
      decideAgentLaunchMode({
        placement: { agent: 'antigravity', callerRendersStructured: false },
        settings: {},
        surface: 'chat'
      })
    ).toThrowError(expect.objectContaining({ reason: 'client_cannot_render_chat' }))
  })
})

describe('a chat-only agent', () => {
  it('is refused wherever another agent would get a terminal', () => {
    const refused = { code: expect.any(String) }
    const placement = { agent: 'doubao' }
    const terminalDefault = { agentDefaultSurface: 'terminal' as const }

    expect(() =>
      decideAgentLaunchMode({ placement, settings: terminalDefault, surface: 'terminal' })
    ).toThrow(expect.objectContaining(refused))
    expect(() =>
      decideAgentLaunchMode({
        placement: { ...placement, terminal: 'term-1' },
        settings: terminalDefault
      })
    ).toThrow(expect.objectContaining(refused))
    expect(decideAgentLaunchMode({ placement, settings: terminalDefault }).mode).toBe('structured')
  })
})
