import { Pencil, RefreshCw } from 'lucide-react-native'
import type { ActionSheetAction } from '../../components/sheets/ActionSheetModal'
import type { Translate } from '../../i18n/mobile-i18n'

/** Rename and Regenerate title, as far as the session's owner takes them. */
export function sessionTitleActions(
  t: Translate,
  offers: Readonly<{ renames: boolean; regenerates: boolean }>,
  on: Readonly<{ rename: () => void; regenerate: () => void }>
): ActionSheetAction[] {
  return [
    ...(offers.renames
      ? [
          {
            id: 'rename',
            label: t('session.terminalActionSheetActions.rename', 'Rename'),
            icon: Pencil,
            skipAutoClose: true,
            onPress: on.rename
          }
        ]
      : []),
    ...(offers.regenerates
      ? [
          {
            id: 'regenerateTitle',
            label: t('session.regenerateTitle.label', 'Regenerate title'),
            icon: RefreshCw,
            onPress: on.regenerate
          }
        ]
      : [])
  ]
}
