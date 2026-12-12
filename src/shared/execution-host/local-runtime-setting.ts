import type { GlobalSettings } from '../settings/global-settings-types'
import { LOCAL_EXECUTION_HOST_ID, type ExecutionHostId } from './execution-host'

type LocalRuntimeSetting = Pick<GlobalSettings, 'localRuntimeDisabled'> | null | undefined

/** Whether the user turned this computer off as a host; only an explicit true does. */
export function isLocalRuntimeDisabled(settings: LocalRuntimeSetting): boolean {
  return settings?.localRuntimeDisabled === true
}

/** Whether rows owned by this host stay visible under the setting. */
export function isExecutionHostShown(
  settings: LocalRuntimeSetting,
  hostId: ExecutionHostId
): boolean {
  return hostId !== LOCAL_EXECUTION_HOST_ID || !isLocalRuntimeDisabled(settings)
}
