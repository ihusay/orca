import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import type { RpcSendParams } from '#shared/rpc-contract/rpc-send-params'
import type { ParamsThen, TypedReplyMethod } from '#shared/rpc-contract/rpc-typed-call'
import type { RuntimeRpcSuccess } from '../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { HandlerContext } from '../dispatch/dispatch'
import { RuntimeClientError } from '../runtime/connection/types'

type SpeechSettingMethod = Extract<
  TypedReplyMethod,
  | `speech.openAiKey.${string}`
  | `speech.compatibleServer.${string}`
  | `speech.terms.${string}`
  | `speech.aiCleanup.${string}`
>

export async function callSpeechSettingMethod<Method extends SpeechSettingMethod>(
  client: Pick<HandlerContext['client'], 'call'>,
  method: Method,
  ...rest: ParamsThen<RpcSendParams<Method>>
): Promise<RuntimeRpcSuccess<RpcResultByMethod[Method]>>
export async function callSpeechSettingMethod(
  client: Pick<HandlerContext['client'], 'call'>,
  method: string,
  params?: object
): Promise<RuntimeRpcSuccess<unknown>> {
  try {
    return params === undefined
      ? await client.call<unknown>(method)
      : await client.call<unknown>(method, params)
  } catch (error) {
    if (isMethodMissing(error, HOSTS_BEFORE.v1_4_236)) {
      throw new RuntimeClientError(
        'incompatible_runtime',
        'This Orca server cannot store voice dictation settings like this yet. Update Orca on the server and try again.'
      )
    }
    throw error
  }
}
