import { Eye, EyeOff, Pencil, Pin, PinOff, RefreshCw, X } from 'lucide-react-native'
import type { ActionSheetAction } from '../../components/sheets/ActionSheetModal'
import type { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { HostSessionTarget } from '../workspace-actions/use-host-session-menu'

/** The rows of a session's menu; each flag says whether its owner takes that action from here. */
export function sessionMenuActions(args: {
  t: ReturnType<typeof useMobileTranslation>
  row: HostSessionTarget['row']
  agent: HostSessionTarget['agent']
  pins: boolean
  renames: boolean
  regenerates: boolean
  reads: boolean
  closes: boolean
  onPin: (pinned: boolean) => void
  onRename: () => void
  onRegenerate: () => void
  onRead: (read: boolean) => void
  onClose: () => void
}): ActionSheetAction[] {
  const { t, row, agent } = args
  const pinned = agent.tab?.pinned === true
  const unread = agent.activity?.unread === true
  // A sub-agent shares its session's tab; the pin is the session's.
  const isSession = !row.agents?.some(({ paneKey }) => paneKey === agent.parentPaneKey)
  return [
    ...(isSession && agent.tab?.canPin && args.pins
      ? [
          {
            id: 'pin',
            label: pinned
              ? t('hostScreen.hostScreenOverlays.unpin', 'Unpin')
              : t('hostScreen.hostScreenOverlays.pin', 'Pin'),
            icon: pinned ? PinOff : Pin,
            onPress: () => args.onPin(!pinned)
          }
        ]
      : []),
    ...(args.renames
      ? [
          {
            id: 'rename',
            label: t('session.terminalActionSheetActions.rename', 'Rename'),
            icon: Pencil,
            skipAutoClose: true,
            onPress: args.onRename
          }
        ]
      : []),
    ...(args.regenerates
      ? [
          {
            id: 'regenerateTitle',
            label: t('session.regenerateTitle.label', 'Regenerate title'),
            icon: RefreshCw,
            onPress: args.onRegenerate
          }
        ]
      : []),
    ...(args.reads
      ? [
          {
            id: 'read',
            label: unread
              ? t('agents.actions.markRead', 'Mark as read')
              : t('agents.actions.markUnread', 'Mark as unread'),
            icon: unread ? Eye : EyeOff,
            onPress: () => args.onRead(unread)
          }
        ]
      : []),
    ...(args.closes
      ? [
          {
            id: 'close',
            label: t('common.close', 'Close'),
            icon: X,
            destructive: true,
            closeBeforePress: true,
            onPress: args.onClose
          }
        ]
      : [])
  ]
}
