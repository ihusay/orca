import type { PreloadApi } from '../../../../../preload/api-types'
import { holdBrowserAttachmentFiles } from '@/lib/files/drop/browser-attachment-files'
import { resolveRuntimeFilePath } from '../workspaces/web-runtime-worktree-catalog'

async function pathExistsOnRuntime(path: string): Promise<boolean> {
  try {
    await resolveRuntimeFilePath(path)
    return true
  } catch {
    return false
  }
}

/** The browser's file picker; resolves empty when the user cancels it. */
function pickBrowserFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.addEventListener('change', () => resolve(Array.from(input.files ?? [])), { once: true })
    input.addEventListener('cancel', () => resolve([]), { once: true })
    input.click()
  })
}

function openExternal(url: string): Promise<void> {
  window.open(url, '_blank', 'noopener,noreferrer')
  return Promise.resolve()
}

function reserveBrowserTab() {
  const tab = window.open('about:blank', '_blank')
  if (!tab) {
    return null
  }
  tab.opener = null
  return { navigate: (url: string) => tab.location.replace(url), close: () => tab.close() }
}

export function createShellApi(): NonNullable<Partial<PreloadApi>['shell']> {
  const openResult = { ok: true } as const
  return {
    openPath: openExternal,
    openInFileManager: () => Promise.resolve(openResult),
    openInExternalEditor: () => Promise.resolve(openResult),
    openUrl: openExternal,
    reserveBrowserTab,
    openFilePath: () => Promise.resolve(false),
    openFileUri: (uri) => {
      void openExternal(uri)
      return Promise.resolve('opened')
    },
    pathExists: async (path) => pathExistsOnRuntime(path),
    // Without this the fallback proxy answers `undefined` and the caller's batch rejects.
    pathsExist: (paths) => Promise.all(paths.map((path) => pathExistsOnRuntime(path))),
    pickAttachment: () => Promise.resolve(null),
    // Tokens for the picked files, which the chat upload reads; a browser has no file paths.
    pickAttachments: async () => holdBrowserAttachmentFiles(await pickBrowserFiles()),
    pickImage: () => Promise.resolve(null),
    pickRepoIconImage: () => Promise.resolve(null),
    pickAudio: () => Promise.resolve(null),
    pickDirectory: () => Promise.resolve(null)
  }
}
