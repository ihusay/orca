import { OrcaQuickActions, type QuickAction } from '../../modules/orca-quick-actions/src'

export async function publishQuickActions(items: QuickAction[]): Promise<void> {
  await OrcaQuickActions?.setItems(items)
}
