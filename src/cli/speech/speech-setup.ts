import type { RuntimeSpeechSetupState } from '../../shared/worktree/catalog/runtime-worktree-contracts'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { getPresentNonBlankStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { callSpeechSettingMethod } from './speech-setting-call'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'

type Client = HandlerContext['client']
type Cleanup = NonNullable<RuntimeSpeechSetupState['aiCleanup']>

const CLEANUP_UNAVAILABLE =
  'This Orca server does not offer AI cleanup here: it needs a newer Orca, or your team blocks it.'

const readSetup = (client: Client) => client.call<RuntimeSpeechSetupState>('speech.models.list', {})

const selectModel = (client: Client, modelId: string) =>
  client.call<RuntimeSpeechSetupState>('speech.dictation.setup', { enabled: true, modelId })

function requireCleanup(setup: RuntimeSpeechSetupState): Cleanup {
  if (!setup.aiCleanup) {
    throw new RuntimeClientError('incompatible_runtime', CLEANUP_UNAVAILABLE)
  }
  return setup.aiCleanup
}

/** A replaced command can send text anywhere, so the agent's name alone would mislead. */
function agentDestination({ agentId, commandOverridden }: Cleanup): string {
  return commandOverridden
    ? `${agentId}, which runs a custom command on this host`
    : `${agentId} on this host`
}

function formatCleanup(setup: RuntimeSpeechSetupState): string {
  if (!setup.aiCleanup) {
    return 'AI cleanup is off.'
  }
  const { on, agentId } = setup.aiCleanup
  const agent = agentDestination(setup.aiCleanup)
  if (on) {
    return `AI cleanup is on. Dictated text goes to ${agent}.`
  }
  return agentId
    ? `AI cleanup is off. It would send dictated text to ${agent}.`
    : 'AI cleanup is off, and no agent on this host can do it.'
}

/** An agent the user hasn't agreed to yet must be named, so text never goes somewhere unseen. */
export function cleanupAgentToUse(
  cleanup: Cleanup,
  named: string | undefined,
  customCommand = false
): string {
  const { agentId, agreed, commandOverridden } = cleanup
  if (!agentId) {
    throw new RuntimeClientError('invalid_argument', 'No agent on this host can do AI cleanup.')
  }
  const unsaid = commandOverridden && !agreed && !customCommand
  if (unsaid || (named === undefined ? !agreed : named !== agentId)) {
    throw new RuntimeClientError(
      'invalid_argument',
      `This sends the text you dictate to ${agentDestination(cleanup)}. To agree, run: orca speech cleanup on --agent ${agentId}${commandOverridden ? ' --custom-command' : ''}`
    )
  }
  return agentId
}

/** Cloud models are never downloaded; one that isn't ready lacks its key. */
export function modelWaitsFor({
  provider,
  status
}: Pick<RuntimeSpeechSetupState['models'][number], 'provider' | 'status'>): string {
  return provider === 'openai' ? 'needs a key: orca speech openai-key set' : status
}

function formatModels({ enabled, selectedModelId, models }: RuntimeSpeechSetupState): string {
  const rows = models.map(
    (model) =>
      `${model.id === selectedModelId ? '*' : ' '} ${model.id}  ${model.label}${model.status === 'ready' ? '' : ` (${modelWaitsFor(model)})`}`
  )
  return [...rows, enabled ? 'Dictation is on.' : 'Dictation is off.'].join('\n')
}

export const SPEECH_SETUP_HANDLERS: Record<string, CommandHandler> = {
  'speech cleanup status': async ({ client, json }) => {
    // Not "off": an older host may run it without saying so.
    printResult(await readSetup(client), json, (setup) =>
      setup.aiCleanup ? formatCleanup(setup) : CLEANUP_UNAVAILABLE
    )
  },
  'speech cleanup on': async ({ client, flags, json }) => {
    const named = getPresentNonBlankStringFlag(flags, 'agent')
    const cleanup = requireCleanup((await readSetup(client)).result)
    const customCommand = flags.has('custom-command')
    const agentId = cleanupAgentToUse(cleanup, named, customCommand)
    printResult(
      await callSpeechSettingMethod(client, 'speech.aiCleanup.set', {
        on: true,
        agentId,
        customCommand
      }),
      json,
      formatCleanup
    )
  },
  'speech cleanup off': async ({ client, json }) => {
    printResult(
      await callSpeechSettingMethod(client, 'speech.aiCleanup.set', { on: false }),
      json,
      formatCleanup
    )
  },
  'speech model list': async ({ client, json }) => {
    printResult(await readSetup(client), json, formatModels)
  },
  'speech model use': async ({ client, flags, json }) => {
    const modelId = getRequiredStringFlag(flags, 'model')
    const model = (await readSetup(client)).result.models.find((entry) => entry.id === modelId)
    if (model?.status !== 'ready') {
      throw new RuntimeClientError(
        'invalid_argument',
        model
          ? `${modelId} isn't ready on this host yet (${modelWaitsFor(model)}).`
          : `No speech model ${modelId} on this host. See: orca speech model list`
      )
    }
    printResult(await selectModel(client, modelId), json, formatModels)
  }
}
