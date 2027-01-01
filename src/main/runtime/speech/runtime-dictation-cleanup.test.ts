import { describe, expect, it } from 'vitest'
import { getDefaultSettings, getDefaultVoiceSettings } from '#shared/orca-profiles/constants'
import { normalizeSourceControlAiSettings } from '#shared/source-control/ai/settings/source-control-ai-settings'
import { setSourceControlActionDefault } from '#shared/source-control/ai/recipes/source-control-ai-actions'
import { dictationCleanupChange, dictationCleanupState } from './runtime-dictation-cleanup'

function settingsWith(agentId: 'claude' | 'codex', voice = {}) {
  const base = getDefaultSettings('/tmp/orca')
  const ai = normalizeSourceControlAiSettings(base.sourceControlAi, base.commitMessageAi)
  return {
    ...base,
    voice: { ...getDefaultVoiceSettings(), ...voice },
    sourceControlAi: {
      ...ai,
      actions: setSourceControlActionDefault(ai.actions, 'dictationCleanup', { agentId })
    }
  }
}

describe('AI cleanup from a paired client', () => {
  it('turns on only for the agent the user was shown', () => {
    const settings = settingsWith('claude')
    expect(dictationCleanupState(settings)).toMatchObject({
      on: false,
      agentId: 'claude',
      agreed: false
    })
    expect(dictationCleanupChange(settings, { on: true, agentId: 'claude' })).toEqual({
      aiCleanup: true,
      aiCleanupConsentAgent: 'claude'
    })
    expect(() => dictationCleanupChange(settings, { on: true, agentId: 'codex' })).toThrow(
      'voice_cleanup_agent_changed'
    )
  })

  it('asks again once the agent changed, and keeps the old answer when turned off', () => {
    const agreed = { aiCleanup: true, aiCleanupConsentAgent: 'claude' }
    expect(dictationCleanupState(settingsWith('claude', agreed))).toMatchObject({
      on: true,
      agreed: true
    })
    expect(dictationCleanupState(settingsWith('codex', agreed))).toMatchObject({
      on: false,
      agreed: false
    })
    expect(dictationCleanupChange(settingsWith('claude', agreed), { on: false })).toEqual({
      aiCleanup: false
    })
  })

  it('says when the agent runs a replaced command', () => {
    const settings = { ...settingsWith('claude'), agentCmdOverrides: { claude: 'my-claude' } }
    expect(dictationCleanupState(settings).commandOverridden).toBe(true)
    const on = { on: true, agentId: 'claude' } as const
    expect(() => dictationCleanupChange(settings, on)).toThrow('voice_cleanup_agent_changed')
    expect(dictationCleanupChange(settings, { ...on, customCommand: true }).aiCleanup).toBe(true)
  })
})
