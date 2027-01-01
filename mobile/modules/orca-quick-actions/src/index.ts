import { requireOptionalNativeModule } from 'expo-modules-core'

/** One entry of the menu a long press on the app icon opens; choosing it opens `url` in the app. */
export type QuickAction = { title: string; subtitle: string; url: string }

type OrcaQuickActionsModule = {
  setItems(items: QuickAction[]): Promise<void>
  /** iOS: the chosen action's url, once. Android delivers it as an ordinary link instead. */
  takePending(): string | null
  addListener(event: 'onQuickAction', listener: () => void): { remove(): void }
}

/** Null in a binary built before the module existed. */
export const OrcaQuickActions =
  requireOptionalNativeModule<OrcaQuickActionsModule>('OrcaQuickActions')
