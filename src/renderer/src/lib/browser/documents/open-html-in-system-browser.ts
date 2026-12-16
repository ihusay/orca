import { toast } from 'sonner'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { translate } from '@/i18n/i18n'
import { openSystemHttpLink } from '@/lib/browser/navigation/http-link-routing'
import { extractIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { getRemoteFileArgs } from '@/runtime/files/runtime-file-routing'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { HTML_PREVIEW_ID, type HtmlPreviewLink } from '../../../../../shared/file-preview/html-host'

/** Host the page's folder so runtime requests (fetch, XHR) for sibling files resolve; a single-file link only serves static references. */
function folderPreview(relativePath: string): { relativePath: string; entry: string } {
  const slash = relativePath.lastIndexOf('/')
  return slash === -1
    ? { relativePath: '', entry: relativePath }
    : { relativePath: relativePath.slice(0, slash), entry: relativePath.slice(slash + 1) }
}

export async function openHtmlInSystemBrowser(
  path: string,
  relativePath: string,
  worktreeId: string,
  context?: RuntimeFileOperationArgs | null,
  /** Runs after the popup is reserved, so pending editor edits reach disk before the host reads it. */
  beforeHost?: () => Promise<void>
): Promise<void> {
  const web = isWebClientLocation()
  const failed = translate(
    'auto.components.right.sidebar.FileExplorerRow.previewFailed',
    'Could not open the HTML preview.'
  )
  // Reserve the tab during the user gesture, before awaiting the server.
  const tab = web ? window.api.shell.reserveBrowserTab?.() : null
  if (web && !tab) {
    toast.error(
      translate(
        'auto.components.right.sidebar.FileExplorerRow.previewBlocked',
        'Allow pop-ups for Orca to open the preview.'
      )
    )
    return
  }
  try {
    if (!web && !context) {
      if (!(await window.api.shell.openFilePath(path, 'local'))) {
        toast.error(failed)
      }
      return
    }
    await beforeHost?.()
    const remote = context && getRemoteFileArgs(context, path)
    if (context && !remote) {
      throw new Error(failed)
    }
    const folder = folderPreview(remote?.relativePath ?? relativePath)
    const link = await callRuntimeRpc<HtmlPreviewLink>(
      remote?.target ?? { kind: 'local' },
      'files.hostHtml',
      {
        worktree: remote?.worktreeSelector ?? toRuntimeWorktreeSelector(worktreeId),
        relativePath: folder.relativePath,
        entry: folder.entry
      }
    )
    const url = new URL(link.url)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      !HTML_PREVIEW_ID.test(link.id) ||
      !url.pathname.includes(`/preview/${link.id}/`)
    ) {
      throw new Error(failed)
    }
    if (tab) {
      tab.navigate(url.href)
    } else {
      await openSystemHttpLink(url.href)
    }
  } catch (error) {
    tab?.close()
    toast.error(extractIpcErrorMessage(error, failed))
  }
}
