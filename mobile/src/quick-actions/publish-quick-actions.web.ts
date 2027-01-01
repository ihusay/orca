import type { QuickAction } from '../../modules/orca-quick-actions/src'
import { askApp } from '../mobile-web-shell/bridge/app-page/page-app-settings'

/** The app owns its icon's menu. One built before the menu existed refuses the ask. */
export async function publishQuickActions(items: QuickAction[]): Promise<void> {
  await askApp({ action: 'set-quick-actions', items })
}
