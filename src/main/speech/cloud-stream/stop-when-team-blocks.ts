import { errorMessage } from '#shared/errors/error-message'
import { assertTeamAllowsCloudVoice } from '../voice-team-policy'
import type { CloudDictationSession } from './cloud-dictation-session'

/**
 * The team can turn cloud voice off while the user speaks. That ends the dictation for good, or a block
 * lifted before stop would upload what was said during it.
 */
export function stopWhenTeamBlocks(
  session: CloudDictationSession,
  onBlocked: (message: string) => void
): CloudDictationSession {
  let blocked: unknown
  const check = (): void => {
    if (blocked) {
      throw blocked
    }
    try {
      assertTeamAllowsCloudVoice()
    } catch (error) {
      blocked = error
      session.cancel()
      throw error
    }
  }
  return {
    feedAudio: (samples, sampleRate) => {
      const before = blocked
      try {
        check()
      } catch (error) {
        if (!before) {
          onBlocked(errorMessage(error))
        }
        return false
      }
      return session.feedAudio(samples, sampleRate)
    },
    finish: async (waitedMs) => {
      check()
      return await session.finish(waitedMs)
    },
    cancel: () => session.cancel()
  }
}
