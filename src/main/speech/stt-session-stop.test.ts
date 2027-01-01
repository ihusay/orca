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
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stopping reads only these fields of a session.
  const session = {
    owner: 'desktop',
    phase: 'active',
    cloud,
    engine: null,
    sink: (event: { type: string; text?: string }) => transcript.accept(event)
  } as unknown as SttSession
  transcript.accept({ type: 'partial', text: 'noise' })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stopping reads only the sessions of the state.
  const stopped = { sessions: new Map([['desktop', session]]) } as unknown as SttSessionState
  await stopSttDictation(stopped)
  expect(transcript.snapshot().text).toBe('')
})

it('opens no cloud connection once the app is quitting', async () => {
  const modelState = Promise.withResolvers<{ status: string }>()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a start asks the model manager only for the model's state.
  const models = { getModelState: () => modelState.promise } as never
  const state = createSttSessionState(models, () => {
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
