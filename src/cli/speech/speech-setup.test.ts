import { describe, expect, it } from 'vitest'
import { cleanupAgentToUse, modelWaitsFor } from './speech-setup'

describe('orca speech cleanup on', () => {
  const cleanup = { on: false, agentId: 'claude', agreed: false, commandOverridden: false }

  it('needs the agent named until the user has agreed to it', () => {
    expect(() => cleanupAgentToUse(cleanup, undefined)).toThrow('--agent claude')
    expect(() => cleanupAgentToUse(cleanup, 'codex')).toThrow('--agent claude')
    expect(cleanupAgentToUse(cleanup, 'claude')).toBe('claude')
    expect(cleanupAgentToUse({ ...cleanup, agreed: true }, undefined)).toBe('claude')
  })

  it('needs a replaced command agreed to as well', () => {
    const replaced = { ...cleanup, commandOverridden: true }
    expect(() => cleanupAgentToUse(replaced, 'claude')).toThrow('custom command')
    expect(cleanupAgentToUse(replaced, 'claude', true)).toBe('claude')
  })
})

it('says a cloud model needs a key, not a download', () => {
  expect(modelWaitsFor({ provider: 'openai', status: 'not-downloaded' })).toContain(
    'openai-key set'
  )
  expect(modelWaitsFor({ provider: 'local', status: 'downloading' })).toBe('downloading')
})
