import type { SpeechModelProvider } from '../../shared/speech/speech-types'
import { getCatalogModel, replaceRetiredSpeechModelId } from './model-catalog'
import {
  canReadOpenAiSpeechApiKey,
  hasOpenAiSpeechApiKey,
  readOpenAiSpeechApiKey
} from './openai-api-key-store'
import {
  canReadOpenAiCompatibleSpeechProvider,
  hasOpenAiCompatibleSpeechProvider,
  readOpenAiCompatibleSpeechProvider
} from './openai-compatible-speech-provider-store'
import { assertTeamAllowsCloudVoice } from './voice-team-policy'
import {
  openAiCompatibleLiveUrl,
  openAiCompatibleTranscriptionUrl
} from '../../shared/speech/openai-compatible-endpoint'

export const OPENAI_TRANSCRIPTION_URL = 'https://api.openai.com/v1/audio/transcriptions'

const OPENAI_TRANSCRIPTION_MODEL_BY_ID: Record<string, string> = {
  'openai-gpt-transcribe': 'gpt-transcribe',
  // Stands in when the live text has gaps.
  'openai-gpt-live-transcribe': 'gpt-transcribe'
}

const OPENAI_LIVE_URL = 'wss://api.openai.com/v1/realtime?intent=transcription'
const OPENAI_LIVE_MODEL = 'gpt-live-transcribe'

export type CloudTranscriptionTarget = {
  url: string
  model: string
  /** Empty when the server takes no key. */
  apiKey: string
  /** Names the service in errors. */
  label: string
  /** Only built-in OpenAI gpt-transcribe targets accept `keywords[]`; compatible servers keep their existing form. */
  supportsKeywords?: boolean
}

export async function hasCloudSpeechCredentials(provider: SpeechModelProvider): Promise<boolean> {
  return provider === 'openai-compatible'
    ? await hasOpenAiCompatibleSpeechProvider()
    : await hasOpenAiSpeechApiKey()
}

/** Headless hosts can't raise keychain prompts, so their readiness verifies decryption. */
export async function canReadCloudSpeechCredentials(
  provider: SpeechModelProvider
): Promise<boolean> {
  return provider === 'openai-compatible'
    ? await canReadOpenAiCompatibleSpeechProvider()
    : await canReadOpenAiSpeechApiKey()
}

/** Reads the key (and the compatible provider's URL) only when audio is ready to upload. */
export async function resolveCloudTranscriptionTarget(
  modelId: string
): Promise<CloudTranscriptionTarget> {
  // The team can turn cloud voice off mid-recording; nothing uploads after that.
  assertTeamAllowsCloudVoice()
  if (getCatalogModel(modelId)?.provider === 'openai-compatible') {
    const provider = await readOpenAiCompatibleSpeechProvider()
    if (!provider) {
      throw new Error('The OpenAI-compatible speech provider is not set up')
    }
    const url = openAiCompatibleTranscriptionUrl(provider.baseUrl)
    return { url, model: provider.model, apiKey: provider.apiKey, label: new URL(url).host }
  }
  // Settings load already moves retired ids; this catches a caller still holding one.
  const model = OPENAI_TRANSCRIPTION_MODEL_BY_ID[replaceRetiredSpeechModelId(modelId)]
  if (!model) {
    throw new Error(`Unknown OpenAI transcription model: ${modelId}`)
  }
  return {
    url: OPENAI_TRANSCRIPTION_URL,
    model,
    apiKey: await readOpenAiSpeechApiKey(),
    label: 'OpenAI',
    supportsKeywords: /^gpt-(live-)?transcribe/.test(model)
  }
}

export class SpeechServerChangedError extends Error {
  constructor() {
    super('The speech server changed during this dictation')
  }
}

/** One dictation keeps the server it started with: audio meant for one must not reach another set meanwhile. */
export function pinCloudTranscriptionTarget(
  resolve: () => Promise<CloudTranscriptionTarget>,
  /** Differs once the server was set or cleared. OpenAI's own never is. */
  serverChanges: () => number = () => 0
): () => Promise<CloudTranscriptionTarget> {
  let pinned: CloudTranscriptionTarget | undefined
  const changes = serverChanges()
  return async () => {
    const current = await resolve()
    // A first read that failed or came late can't tell which server the user was speaking to.
    if (!pinned && changes !== serverChanges()) {
      throw new SpeechServerChangedError()
    }
    // Same server: the current key wins, in case it was replaced.
    if (!pinned || (pinned.url === current.url && pinned.model === current.model)) {
      pinned = current
    }
    return pinned
  }
}

/** Where the same model streams text while the user speaks. */
export function liveTranscriptionTarget(
  modelId: string,
  target: CloudTranscriptionTarget
): Omit<CloudTranscriptionTarget, 'supportsKeywords'> {
  return getCatalogModel(modelId)?.provider === 'openai-compatible'
    ? { ...target, url: openAiCompatibleLiveUrl(target.url) }
    : { ...target, url: OPENAI_LIVE_URL, model: OPENAI_LIVE_MODEL }
}
