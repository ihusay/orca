import {
  getPresentNonBlankRepeatedStringFlag,
  getPresentNonBlankStringFlag,
  getRequiredStringFlag
} from '../arguments/flags'
import type {
  CompatibleSpeechServerStatus,
  OpenAiSpeechKeyStatus,
  SpeechTermsState
} from '#shared/rpc-contract/speech/speech-rpc-results'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { OPENAI_SPEECH_KEY_MAX_LENGTH } from '../../shared/rpc-contract/speech/speech-params'
import { callSpeechSettingMethod } from './speech-setting-call'
import { SPEECH_SETUP_HANDLERS } from './speech-setup'
import { readApiKeyFromStdin } from '../arguments/stdin-api-key'

function formatKeyStatus(status: OpenAiSpeechKeyStatus): string {
  if (!status.configured) {
    return 'No OpenAI key for voice dictation on this host.'
  }
  return status.protection === 'plaintext'
    ? 'OpenAI key saved on this host, unencrypted: this host cannot seal secrets.'
    : 'OpenAI key saved on this host.'
}

export function readOpenAiKeyFromStdin(
  stdin?: AsyncIterable<unknown> & { isTTY?: boolean }
): Promise<string> {
  return readApiKeyFromStdin(
    {
      name: 'an OpenAI key',
      pipeExample: 'printf %s "$OPENAI_API_KEY" | orca speech openai-key set',
      maxLength: OPENAI_SPEECH_KEY_MAX_LENGTH
    },
    stdin
  )
}

function formatServer({ server }: CompatibleSpeechServerStatus): string {
  return server
    ? `Voice dictation server: ${server.baseUrl} (model ${server.model}, ${server.hasApiKey ? 'with' : 'no'} API key)`
    : 'No OpenAI-compatible voice dictation server on this host.'
}

function formatTerms({ terms }: SpeechTermsState): string {
  return terms.length === 0
    ? 'No dictation words saved on this host.'
    : terms
        .map(({ term, heardAs }) => (heardAs ? `${term} (heard as ${heardAs})` : term))
        .join('\n')
}

function readTerms(flags: HandlerContext['flags']): string[] {
  const terms = getPresentNonBlankRepeatedStringFlag(flags, 'term')
  if (terms.length === 0) {
    throw new RuntimeClientError('invalid_argument', 'Name at least one term.')
  }
  return terms
}

const readServerKeyFromStdin = (): Promise<string> =>
  readApiKeyFromStdin({
    name: 'an API key',
    pipeExample:
      'printf %s "$KEY" | orca speech server set --url <base-url> --model <name> --key-stdin',
    maxLength: OPENAI_SPEECH_KEY_MAX_LENGTH
  })

export const SPEECH_HANDLERS: Record<string, CommandHandler> = {
  ...SPEECH_SETUP_HANDLERS,
  'speech server status': async ({ client, json }) => {
    printResult(
      await callSpeechSettingMethod(client, 'speech.compatibleServer.status'),
      json,
      formatServer
    )
  },
  'speech server set': async ({ client, flags, json }) => {
    const result = await callSpeechSettingMethod(client, 'speech.compatibleServer.set', {
      baseUrl: getRequiredStringFlag(flags, 'url'),
      model: getRequiredStringFlag(flags, 'model'),
      ...(flags.has('key-stdin') ? { apiKey: await readServerKeyFromStdin() } : {})
    })
    printResult(result, json, formatServer)
  },
  'speech server clear': async ({ client, json }) => {
    printResult(
      await callSpeechSettingMethod(client, 'speech.compatibleServer.clear'),
      json,
      formatServer
    )
  },
  'speech terms list': async ({ client, json }) => {
    printResult(await callSpeechSettingMethod(client, 'speech.terms.list'), json, formatTerms)
  },
  'speech terms add': async ({ client, flags, json }) => {
    const terms = readTerms(flags)
    const heardAs = getPresentNonBlankStringFlag(flags, 'heard-as')
    if (heardAs !== undefined && terms.length > 1) {
      throw new RuntimeClientError('invalid_argument', '--heard-as takes exactly one term.')
    }
    const result = await callSpeechSettingMethod(client, 'speech.terms.add', {
      terms: terms.map((term) => ({ term, ...(heardAs === undefined ? {} : { heardAs }) }))
    })
    printResult(result, json, formatTerms)
  },
  'speech terms remove': async ({ client, flags, json }) => {
    const result = await callSpeechSettingMethod(client, 'speech.terms.remove', {
      terms: readTerms(flags)
    })
    printResult(result, json, formatTerms)
  },
  'speech openai-key status': async ({ client, json }) => {
    const result = await callSpeechSettingMethod(client, 'speech.openAiKey.status')
    printResult(result, json, formatKeyStatus)
  },
  'speech openai-key set': async ({ client, json }) => {
    const apiKey = await readOpenAiKeyFromStdin()
    const result = await callSpeechSettingMethod(client, 'speech.openAiKey.set', { apiKey })
    printResult(result, json, formatKeyStatus)
  },
  'speech openai-key clear': async ({ client, json }) => {
    const result = await callSpeechSettingMethod(client, 'speech.openAiKey.clear')
    printResult(result, json, formatKeyStatus)
  }
}
