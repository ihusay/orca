import type { SecretAtRestProtection } from '../../secure-storage/secret-at-rest-protection'
import type { OpenAiCompatibleSpeechProviderSummary } from '../../speech/speech-types'
import type { RuntimeSpeechSetupState } from '../../worktree/catalog/runtime-worktree-contracts'
import type { DictationTerm } from '../../speech/dictation/dictation-dictionary'
import type { DictationTranscriptSnapshot } from '../../speech/dictation/dictation-transcript'

export type OpenAiSpeechKeyStatus = {
  configured: boolean
  protection: SecretAtRestProtection | null
}

/** The OpenAI-compatible server dictation can use; null when none is saved. */
export type CompatibleSpeechServerStatus = { server: OpenAiCompatibleSpeechProviderSummary | null }

/** This host's personal dictation terms, used in every project and chat. */
export type SpeechTermsState = { terms: DictationTerm[] }

export type SpeechRpcResults = {
  /** The text so far comes only when it changed, or about once a second. */
  'speech.dictation.chunk': {
    dictationId: string
    audioLimitReached?: true
  } & Partial<DictationTranscriptSnapshot>
  'speech.dictation.finish': { dictationId: string; text: string }
  'speech.dictation.setup': RuntimeSpeechSetupState
  'speech.aiCleanup.set': RuntimeSpeechSetupState
  'speech.compatibleServer.clear': CompatibleSpeechServerStatus
  'speech.compatibleServer.set': CompatibleSpeechServerStatus
  'speech.compatibleServer.status': CompatibleSpeechServerStatus
  'speech.models.list': RuntimeSpeechSetupState
  'speech.openAiKey.clear': OpenAiSpeechKeyStatus
  'speech.openAiKey.set': OpenAiSpeechKeyStatus
  'speech.openAiKey.status': OpenAiSpeechKeyStatus
  'speech.terms.add': SpeechTermsState
  'speech.terms.list': SpeechTermsState
  'speech.terms.remove': SpeechTermsState
}
