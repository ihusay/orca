import { afterEach, expect, it, vi } from 'vitest'
import { getCatalogModel } from '../model-catalog'
import { openAiCompatibleSpeechProviderChanges } from '../openai-compatible-speech-provider-store'
import { isCloudVoiceBlockedByTeam } from '../voice-team-policy'
import { createCloudSession } from './create-cloud-session'

vi.mock('../voice-team-policy', () => {
  const isCloudVoiceBlockedByTeam = vi.fn(() => false)
  return {
    isCloudVoiceBlockedByTeam,
    assertTeamAllowsCloudVoice: () => {
      if (isCloudVoiceBlockedByTeam()) {
        throw new Error('blocked')
      }
    }
  }
})
vi.mock('../openai-api-key-store', () => ({ readOpenAiSpeechApiKey: async () => 'test-key' }))
vi.mock('../openai-compatible-speech-provider-store', () => ({
  openAiCompatibleSpeechProviderChanges: vi.fn(() => 0)
}))

afterEach(() => vi.unstubAllGlobals())

function uploadOnlyDictation() {
  const fetched = vi.fn(async () => Response.json({ text: 'uploaded' }))
  vi.stubGlobal('fetch', fetched)
  const onFatal = vi.fn()
  const session = createCloudSession({
    manifest: getCatalogModel('openai-gpt-transcribe')!,
    language: undefined,
    vocabulary: [],
    onPartial: () => undefined,
    onFatal
  })
  session.feedAudio(new Float32Array(16_000).fill(0.3), 16_000)
  return { session, fetched, onFatal }
}

it('keeps a dictation to OpenAI when the compatible server changes meanwhile', async () => {
  const { session } = uploadOnlyDictation()
  vi.mocked(openAiCompatibleSpeechProviderChanges).mockReturnValue(1)
  expect(await session.finish()).toBe('uploaded')
})

it('uploads nothing once the team blocked cloud voice, even if it allows it again', async () => {
  const { session, fetched, onFatal } = uploadOnlyDictation()
  vi.mocked(isCloudVoiceBlockedByTeam).mockReturnValue(true)
  session.feedAudio(new Float32Array(16_000), 16_000)
  session.feedAudio(new Float32Array(16_000), 16_000)
  vi.mocked(isCloudVoiceBlockedByTeam).mockReturnValue(false)
  await expect(session.finish()).rejects.toThrow('blocked')
  expect(onFatal).toHaveBeenCalledExactlyOnceWith('blocked')
  expect(fetched).not.toHaveBeenCalled()
})
