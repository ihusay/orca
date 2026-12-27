import { useState } from 'react'
import { ConfirmModal } from '../../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { Translate } from '../../i18n/mobile-i18n'
import type { ListedSession } from '../workspace-actions/host-session-close-target'
import type { HostScreenController } from '../use-host-screen-controller'

function closeQuestionText(
  t: Translate,
  title: string,
  { stops, pinned }: Pick<ListedSession, 'stops' | 'pinned'>
): string {
  if (pinned && stops === null) {
    return t('hostScreen.closeSession.pinned', '{{title}} is pinned.', { title })
  }
  if (stops === 'waiting') {
    return pinned
      ? t(
          'hostScreen.closeSession.pinnedWaiting',
          '{{title}} is pinned and waiting for you. Closing it may stop it.',
          { title }
        )
      : t(
          'hostScreen.closeSession.waiting',
          '{{title}} is waiting for you. Closing the tab may stop it.',
          { title }
        )
  }
  return pinned
    ? t(
        'hostScreen.closeSession.pinnedWorking',
        '{{title}} is pinned and still working. Closing it may stop it.',
        { title }
      )
    : t(
        'hostScreen.closeSession.working',
        '{{title}} is still working. Closing the tab may stop it.',
        { title }
      )
}

export function HostSessionCloseConfirm({ controller }: { controller: HostScreenController }) {
  const t = useMobileTranslation()
  const {
    sessionCloseConfirm: target,
    confirmSessionClose,
    cancelSessionClose
  } = controller.sessionClose
  // Kept after the confirm closes, so its words hold still while it slides away.
  const [last, setLast] = useState(target)
  if (target && target !== last) {
    setLast(target)
  }
  return (
    <ConfirmModal
      visible={target !== null}
      title={
        last?.session.onePane
          ? t('hostScreen.closeSession.paneTitle', 'Close this pane?')
          : t('hostScreen.closeSession.title', 'Close this tab?')
      }
      message={last ? closeQuestionText(t, last.title, last.session) : ''}
      confirmLabel={
        last?.session.onePane
          ? t('hostScreen.closeSession.closePane', 'Close pane')
          : t('session.tabMenu.closeTab', 'Close tab')
      }
      destructive
      onConfirm={confirmSessionClose}
      onCancel={cancelSessionClose}
    />
  )
}
