import { useState } from 'react'
import { ConfirmModal } from '../../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { HostScreenController } from '../use-host-screen-controller'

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
  const title = last?.title ?? ''
  return (
    <ConfirmModal
      visible={target !== null}
      title={t('hostScreen.closeSession.title', 'Close this tab?')}
      message={
        last?.kind === 'waiting'
          ? t(
              'hostScreen.closeSession.waiting',
              '{{title}} is waiting for you. Closing the tab may stop it.',
              { title }
            )
          : t(
              'hostScreen.closeSession.working',
              '{{title}} is still working. Closing the tab may stop it.',
              { title }
            )
      }
      confirmLabel={t('session.tabMenu.closeTab', 'Close tab')}
      destructive
      onConfirm={confirmSessionClose}
      onCancel={cancelSessionClose}
    />
  )
}
