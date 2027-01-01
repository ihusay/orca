import type { SpeechModelManifest } from '#shared/speech/speech-types'
import {
  liveTranscriptionTarget,
  pinCloudTranscriptionTarget,
  resolveCloudTranscriptionTarget
} from '../cloud-transcription-target'
import { openAiCompatibleSpeechProviderChanges } from '../openai-compatible-speech-provider-store'
import { OpenAiTranscriptionSession } from '../openai-transcription-client'
import type { CloudDictationSession } from './cloud-dictation-session'
import { createOpenAiLiveTranscriber } from './openai-live-stream'
import { stopWhenTeamBlocks } from './stop-when-team-blocks'
import { StreamingCloudSession } from './streaming-cloud-session'

export type CloudSessionOptions = {
  manifest: SpeechModelManifest
  language: string | undefined
  vocabulary: readonly string[]
  onPartial: (text: string) => void
  onFatal: (message: string) => void
}

export function createCloudSession(options: CloudSessionOptions): CloudDictationSession {
  return stopWhenTeamBlocks(createUnguardedSession(options), options.onFatal)
}

function createUnguardedSession(options: CloudSessionOptions): CloudDictationSession {
  const { manifest, language, vocabulary } = options
  const resolveTarget = pinCloudTranscriptionTarget(
    () => resolveCloudTranscriptionTarget(manifest.id),
    manifest.provider === 'openai-compatible' ? openAiCompatibleSpeechProviderChanges : undefined
  )
  const recording = new OpenAiTranscriptionSession(resolveTarget, language, vocabulary)
  // Any compatible server may stream; one that doesn't refuses at once, and the recording stands in.
  if (!manifest.streaming && manifest.provider !== 'openai-compatible') {
    return recording
  }
  return new StreamingCloudSession({
    live: createOpenAiLiveTranscriber({
      resolveTarget: async () => liveTranscriptionTarget(manifest.id, await resolveTarget()),
      uploadsAlike: manifest.provider === 'openai',
      language,
      vocabulary
    }),
    recording,
    onPartial: options.onPartial,
    onFatal: options.onFatal
  })
}
