import { expect, it } from 'vitest'
import { DictationTranscript } from '#shared/speech/dictation/dictation-transcript'
import type { CloudDictationSession } from './cloud-stream/cloud-dictation-session'
import type { SttSession, SttSessionState } from './stt-session-state'
import { startSttDictation } from './stt-session-start'
import { createSttSessionState } from './stt-session-state'
import { shutDownSttEngine, stopSttDictation } from './stt-session-stop'

it('takes back words shown while speaking when the final text is empty', async () => {
  const transcript = new DictationTranscript()
  const cloud: CloudDictationSession = {
    feedAudio: () => false,
    finish: async () => '',
    cancel: () => undefined
  }
  const session = {
    owner: 'desktop',
    phase: 'active',
    cloud,
    engine: null,
    sink: (event: { type: string; text?: string }) => transcript.accept(event)
  } as unknown as SttSession
  transcript.accept({ type: 'partial', text: 'noise' })
  await stopSttDictation({
    sessions: new Map([['desktop', session]])
  } as unknown as SttSessionState)
  expect(transcript.snapshot().text).toBe('')
})

it('opens no cloud connection once the app is quitting', async () => {
  const modelState = Promise.withResolvers<{ status: string }>()
  const state = createSttSessionState({ getModelState: () => modelState.promise } as never, () => {
    throw new Error('no worker')
  })
  const starting = startSttDictation(state, 'openai-gpt-live-transcribe', () => undefined)
  await shutDownSttEngine(state)
  modelState.resolve({ status: 'ready' })
  await expect(starting).rejects.toThrow('dictation_canceled')
  await expect(
    startSttDictation(state, 'openai-gpt-live-transcribe', () => undefined)
  ).rejects.toThrow()
})
