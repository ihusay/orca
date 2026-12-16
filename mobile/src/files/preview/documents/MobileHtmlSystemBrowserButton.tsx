import { useRef } from 'react'
import { Eye } from 'lucide-react-native'
import { htmlFolderPreview } from '#shared/file-preview/html-host'
import { asNavBarButton, NavBarButton } from '../../../components/nav-bar/NavBarButton'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { openExternalLink } from '../../../platform/external-links/external-link'
import { triggerError, triggerSelection } from '../../../platform/haptics/haptics'
import { interpretOrThrowRefusalMessage } from '../../../transport/rpc/rpc-refusal-message'
import {
  htmlPreviewHostRun,
  type MobileFilePreviewRpcSender
} from '../mobile-file-preview-operations'

type Props = {
  client: MobileFilePreviewRpcSender | null
  worktreeId: string
  relativePath: string
  /** The host serves what is on disk, so unsaved edits would be left out. */
  disabled?: boolean
  showToast: (message: string) => void
}

/**
 * The in-app preview seals the page (no scripts). This hosts the saved file on the server and
 * opens its link in the system browser, where scripts and the page's own resources work.
 */
export function MobileHtmlSystemBrowserButton({
  client,
  worktreeId,
  relativePath,
  disabled,
  showToast
}: Props) {
  const t = useMobileTranslation()
  const busyRef = useRef(false)
  const open = async () => {
    if (!client || busyRef.current) {
      return
    }
    busyRef.current = true
    triggerSelection()
    const failed = t(
      'components.htmlPreview.systemBrowserFailed',
      'Could not open the HTML preview.'
    )
    try {
      const response = await htmlPreviewHostRun.request(client, {
        worktree: `id:${worktreeId}`,
        ...htmlFolderPreview(relativePath)
      })
      const { url } = interpretOrThrowRefusalMessage(
        () => htmlPreviewHostRun.interpret(response),
        failed
      )
      const parsed = new URL(url)
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new Error(failed)
      }
      if (!(await openExternalLink(parsed.href))) {
        throw new Error(failed)
      }
    } catch (error) {
      triggerError()
      showToast(error instanceof Error && error.message ? error.message : failed)
    } finally {
      busyRef.current = false
    }
  }
  return (
    <NavBarButton
      icon={Eye}
      onPress={() => void open()}
      disabled={disabled || !client}
      accessibilityLabel={t(
        'components.htmlPreview.openInSystemBrowser',
        'Preview in system browser'
      )}
    />
  )
}

asNavBarButton(MobileHtmlSystemBrowserButton)
