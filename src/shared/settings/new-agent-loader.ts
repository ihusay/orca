import type { GlobalSettings } from './global-settings-types'

/** Off unless switched on: this fork's default mark is the ring around a green dot. */
export function newAgentLoaderEnabled(
  settings: Pick<GlobalSettings, 'experimentalNewAgentLoader'> | null | undefined
): boolean {
  return settings?.experimentalNewAgentLoader === true
}
