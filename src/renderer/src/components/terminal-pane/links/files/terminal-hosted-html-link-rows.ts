import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { canShowWorkspaceFileBrowserAction } from '@/lib/browser/documents/file-preview'
import { openHtmlInSystemBrowser } from '@/lib/browser/documents/open-html-in-system-browser'
import { httpLinkDestinationLabel } from '@/lib/browser/navigation/http-link-destinations'
import { getRelativePathInsideWorktree } from '@/runtime/files/runtime-file-routing'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { isHtmlFilePath } from '@/lib/files/open/local-html-file-destinations'

type LinkRow = { external?: boolean; label: string; run: () => void | Promise<void> }

/** "Open file" for an HTML link whose default is the browser: the source opens in the editor. */
export function hostedHtmlOpenFileRow(run: () => void, t: Translate = translate): LinkRow {
  return {
    label: t('auto.components.terminal.pane.TerminalLinkActionPopover.openFile', 'Open file'),
    run
  }
}

/**
 * "System Browser" for an HTML file this computer cannot launch: the host serves a preview link.
 * The host addresses pages by workspace-relative path, so a file outside the workspace gets no row.
 */
export function hostedHtmlSystemBrowserRow(args: {
  eligible: boolean
  mappedPath: string
  deps: { worktreeId: string; worktreePath: string; runtimeEnvironmentId?: string | null }
  t: Translate
}): LinkRow | null {
  const { eligible, mappedPath, deps, t } = args
  const relativePath = eligible
    ? getRelativePathInsideWorktree(deps.worktreePath, mappedPath)
    : null
  const environmentId = deps.runtimeEnvironmentId
  if (relativePath === null || !(isWebClientLocation() || environmentId)) {
    return null
  }
  return {
    external: true,
    label: httpLinkDestinationLabel('system', t),
    run: () =>
      openHtmlInSystemBrowser(
        mappedPath,
        relativePath,
        deps.worktreeId,
        environmentId
          ? {
              target: runtimeTargetForOwnerEnvironment(environmentId),
              worktreeId: deps.worktreeId,
              worktreePath: deps.worktreePath
            }
          : null
      )
  }
}

/** Remote HTML preview rows: System Browser + Open file secondary rows, and Orca Browser primary row. */
export function buildRemoteHtmlLinkPreviewRows(args: {
  remoteHtmlEligible: boolean
  sourceHostResolved: boolean
  mappedPath: string
  deps: { worktreeId: string; worktreePath: string; runtimeEnvironmentId?: string | null }
  openInBrowser: () => void
  openInEditor: () => void
  t: Translate
}): { secondaryRows: (LinkRow | null)[]; primaryRow: LinkRow | null } {
  const {
    remoteHtmlEligible,
    sourceHostResolved,
    mappedPath,
    deps,
    openInBrowser,
    openInEditor,
    t
  } = args
  const isHtml = remoteHtmlEligible && isHtmlFilePath(mappedPath)
  const systemBrowserRow = hostedHtmlSystemBrowserRow({
    eligible: isHtml && sourceHostResolved,
    mappedPath,
    deps,
    t
  })
  const canPreview =
    isHtml && canShowWorkspaceFileBrowserAction(useAppStore.getState(), deps.worktreeId, mappedPath)
  return {
    secondaryRows: [systemBrowserRow, canPreview ? hostedHtmlOpenFileRow(openInEditor, t) : null],
    primaryRow: canPreview
      ? { external: false, label: httpLinkDestinationLabel('orca', t), run: openInBrowser }
      : null
  }
}
