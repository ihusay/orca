import type { RpcSendParams } from '#shared/rpc-contract/rpc-send-params'
import type { ParamsThen, TypedReplyMethod } from '#shared/rpc-contract/rpc-typed-call'
import type { HostSettingsReply } from '#shared/rpc-contract/client-ui/client-settings-rpc-results'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import type { AgentDefaultSurface } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import type { StoredWebRuntimeEnvironment } from '../../pairing/web-runtime-environment'
import { AGENT_SESSION_USAGE_LIMIT_AUTO_CONTINUE_RUNTIME_CAPABILITY } from '../../../../../shared/agent-session/lifecycle/operations/agent-session-create-capabilities'
import { runtimeChatPermissionSetting } from './web-preference-normalization'
import { callEnvironmentEnvelope } from '../../runtime/client/web-runtime-calls'
import { requireActiveEnvironmentOrNull } from '../../runtime/client/web-runtime-session'
import { zcodePlanSiteOwner } from './web-zcode-plan-site'

let consent: { owner: string | null; value: boolean | undefined } | undefined
// The serving host decides what an agent opens as: the browser keeps no copy of its own.
let surface: { owner: string; value: AgentDefaultSurface | undefined } | undefined

export function publish(
  environment: StoredWebRuntimeEnvironment,
  settings: HostSettingsReply
): void {
  if (environment.id === requireActiveEnvironmentOrNull()?.id) {
    surface = {
      owner: environment.id,
      value:
        settings.agentDefaultSurface === 'chat' || settings.agentDefaultSurface === 'terminal'
          ? settings.agentDefaultSurface
          : undefined
    }
  }
  const owner = zcodePlanSiteOwner(environment)
  if (owner === zcodePlanSiteOwner(requireActiveEnvironmentOrNull())) {
    consent = {
      owner,
      value:
        typeof settings.nativeChatAutoContinueAfterUsageLimit === 'boolean'
          ? settings.nativeChatAutoContinueAfterUsageLimit
          : undefined
    }
  }
}

/** The surface the active host reported; undefined for an older host or before its first reply. */
export function hostAgentDefaultSurface(): AgentDefaultSurface | undefined {
  const environment = requireActiveEnvironmentOrNull()
  return environment && surface?.owner === environment.id ? surface.value : undefined
}

export function project(settings: GlobalSettings): GlobalSettings {
  const environment = requireActiveEnvironmentOrNull()
  const hostSurface = hostAgentDefaultSurface()
  return {
    ...settings,
    ...(hostSurface ? { agentDefaultSurface: hostSurface } : {}),
    nativeChatAutoContinueAfterUsageLimit:
      consent?.owner === zcodePlanSiteOwner(environment) ? consent?.value : undefined
  }
}

export async function call<Method extends TypedReplyMethod>(
  environment: StoredWebRuntimeEnvironment,
  method: Method,
  ...rest: ParamsThen<RpcSendParams<Method>>
): Promise<RpcResultByMethod[Method]>
export async function call(
  environment: StoredWebRuntimeEnvironment,
  method: string,
  params?: unknown
): Promise<unknown> {
  const response = await callEnvironmentEnvelope<unknown>(
    environment.id,
    method,
    params,
    15_000,
    environment.pairingRevision ?? environment.createdAt
  )
  if (!response.ok) {
    throw Object.assign(new Error(response.error.message), { code: response.error.code })
  }
  return response.result
}

export async function updates(
  settings: Partial<GlobalSettings>,
  environment: StoredWebRuntimeEnvironment
): Promise<Partial<GlobalSettings>> {
  const result: Partial<GlobalSettings> = runtimeChatPermissionSetting(settings, false)
  // Only a host that reported the setting takes the write; settings.update is strict.
  if (settings.agentDefaultSurface !== undefined && hostAgentDefaultSurface() !== undefined) {
    result.agentDefaultSurface = settings.agentDefaultSurface
  }
  if (typeof settings.nativeChatAutoContinueAfterUsageLimit === 'boolean') {
    const status = await call(environment, 'status.get')
    if (status.capabilities?.includes(AGENT_SESSION_USAGE_LIMIT_AUTO_CONTINUE_RUNTIME_CAPABILITY)) {
      return {
        ...result,
        nativeChatAutoContinueAfterUsageLimit: settings.nativeChatAutoContinueAfterUsageLimit
      }
    }
  }
  return result
}

/** A choice the host did not save must not look saved, so these writes fail loudly instead of staying local. */
export function mustReachHost(updates: Partial<GlobalSettings>): boolean {
  return (
    typeof updates.nativeChatAutoContinueAfterUsageLimit === 'boolean' ||
    updates.agentDefaultSurface !== undefined
  )
}
