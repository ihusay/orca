import {
  isDictationCleanupOn,
  resolveDictationCleanupAgent
} from '#shared/speech/dictation/dictation-cleanup'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { CUSTOM_AGENT_ID } from '#shared/source-control/ai/generation/commit-message-agent-spec'
import type { VoiceSettings } from '#shared/speech/speech-types'
import type { RuntimeDictationCleanupState } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { assertTeamAllowsCloudVoice } from '../../speech/voice-team-policy'

export type DictationCleanupChange =
  | { on: true; agentId: string; customCommand?: boolean }
  | { on: false }

type CleanupSettings = Parameters<typeof isDictationCleanupOn>[0] &
  Pick<Partial<GlobalSettings>, 'agentCmdOverrides'>

/** What a paired phone or browser shows for AI cleanup, which this host runs on what they dictate. */
export function dictationCleanupState(settings: CleanupSettings): RuntimeDictationCleanupState {
  const agentId = resolveDictationCleanupAgent(settings)
  return {
    on: isDictationCleanupOn(settings),
    agentId,
    agreed: agentId !== null && settings.voice?.aiCleanupConsentAgent === agentId,
    commandOverridden:
      agentId === CUSTOM_AGENT_ID ||
      Object.entries(settings.agentCmdOverrides ?? {}).some(
        ([id, command]) => id === agentId && Boolean(command?.trim())
      )
  }
}

/** Turning it on records consent for the agent the user was shown, never for one picked since. */
export function dictationCleanupChange(
  settings: CleanupSettings,
  change: DictationCleanupChange
): Partial<VoiceSettings> {
  if (!change.on) {
    return { aiCleanup: false }
  }
  assertTeamAllowsCloudVoice()
  const { agentId, agreed, commandOverridden } = dictationCleanupState(settings)
  const unseenCommand = commandOverridden && !agreed && !change.customCommand
  if (change.agentId !== agentId || unseenCommand) {
    throw new Error('voice_cleanup_agent_changed')
  }
  return { aiCleanup: true, aiCleanupConsentAgent: change.agentId }
}
