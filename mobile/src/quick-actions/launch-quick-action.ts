import { OrcaQuickActions } from '../../modules/orca-quick-actions/src'

// Read as the app starts: a launch from a quick action must not reopen the last screen over it.
let launchUrl = OrcaQuickActions?.takePending() ?? null
let chosen = launchUrl !== null

export const quickActionChosen = (): boolean => chosen

/** The launch's action once, then whatever native holds now. */
export function takeQuickActionUrl(): string | null {
  const url = launchUrl ?? OrcaQuickActions?.takePending() ?? null
  launchUrl = null
  chosen ||= url !== null
  return url
}
