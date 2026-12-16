import { isHostedHtmlPath, type HtmlPreviewLink } from '#shared/file-preview/html-host'
import { getFileOpenPosition } from './file-open-position'
import type { GitStatusEntry } from '#shared/git/status/git-status-types'
import { stagedRenameSource } from '#shared/git/status/git-status-staged-rename-source'
import type { RuntimeFileOpenResult } from '#shared/file-access/runtime-editor-file-open'
import type { RuntimeNavigationTarget } from '#shared/remote-runtime/session-graph/runtime-navigation'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { readFileChanges } from './file-change-entries'
import { callFileOpen } from './file-open-call'
import {
  formatOpenChangedResult,
  type FileOpenRecord,
  type OpenChangedMode
} from './file-open-changed-format'
import { resolveFilePath } from './file-open-path'
import {
  getOptionalWorktreeSelector,
  resolveCurrentWorktreeSelector
} from '../workspace-selection/workspace-selector'

async function getFileWorktreeSelector({ flags, cwd, client }: HandlerContext): Promise<string> {
  const worktree = flags.get('worktree')
  if (flags.has('worktree') && (typeof worktree !== 'string' || worktree.length === 0)) {
    throw new RuntimeClientError('invalid_argument', 'Missing value for --worktree.')
  }
  const explicit = await getOptionalWorktreeSelector(flags, 'worktree', cwd, client)
  if (explicit) {
    return explicit
  }
  if (client.isRemote) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Remote file commands require --worktree because the client cwd cannot identify a server worktree.'
    )
  }
  return await resolveCurrentWorktreeSelector(cwd, client)
}

function getOpenChangedMode(flags: Map<string, string | boolean>): OpenChangedMode {
  const value = flags.get('mode')
  if (flags.has('mode') && (typeof value !== 'string' || value.length === 0)) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Missing value for --mode. Use edit, diff, or both.'
    )
  }
  const mode = getOptionalStringFlag(flags, 'mode') ?? 'diff'
  if (mode === 'edit' || mode === 'diff' || mode === 'both') {
    return mode
  }
  throw new RuntimeClientError('invalid_argument', 'Invalid --mode. Use edit, diff, or both.')
}

// caller leaves views unchanged; --focus moves only the host window, preserving paired viewers.
function getFileOpenNavigation(flags: Map<string, string | boolean>): RuntimeNavigationTarget {
  return flags.get('focus') === true ? 'all' : 'caller'
}

function canOpenEntryForEdit(entry: GitStatusEntry): string | null {
  if (entry.status === 'deleted') {
    return 'deleted file has no edit target'
  }
  if (entry.conflictStatus === 'unresolved') {
    return 'unresolved conflict may not have a single editable file'
  }
  return null
}

async function openFileEdit(
  ctx: HandlerContext,
  worktree: string,
  path: string,
  navigation: RuntimeNavigationTarget
): Promise<FileOpenRecord> {
  const result = await callFileOpen(ctx, 'files.open', {
    worktree,
    relativePath: path,
    navigation
  })
  return {
    path,
    mode: 'edit',
    opened: result.result.opened,
    kind: result.result.kind,
    ...(result.result.opened ? {} : { skipped: true, reason: `${result.result.kind} file` })
  }
}

async function openFileDiff(
  ctx: HandlerContext,
  worktree: string,
  path: string,
  staged: boolean,
  navigation: RuntimeNavigationTarget,
  oldPath: string | undefined
): Promise<FileOpenRecord> {
  const result = await callFileOpen(ctx, 'files.openDiff', {
    worktree,
    relativePath: path,
    staged,
    navigation,
    oldPath
  })
  return {
    path,
    mode: 'diff',
    staged,
    opened: result.result.opened,
    kind: result.result.kind,
    ...(result.result.opened ? {} : { skipped: true, reason: `${result.result.kind} file` })
  }
}

// Without the rename source a headless staged diff renders as an addition; the lookup is best-effort.
async function readStagedRenameSource(
  ctx: HandlerContext,
  worktree: string,
  relativePath: string
): Promise<string | undefined> {
  try {
    const { status } = await readFileChanges(ctx.client, worktree)
    const targetPath = relativePath.replace(/\\/g, '/')
    return stagedRenameSource(
      status.result.entries.find((entry) => entry.area === 'staged' && entry.path === targetPath)
    )
  } catch {
    return undefined
  }
}

// A declined single-file open must exit unsuccessfully even when the RPC succeeded.
function requireOpened(result: RuntimeFileOpenResult, target: string): void {
  if (!result.opened) {
    throw new RuntimeClientError(
      'file_not_opened',
      `Did not open ${target}: the Orca app declined this ${result.kind} file.`,
      { nextSteps: ['Update the Orca app, which opens every file type the File Explorer does.'] }
    )
  }
}

function formatFileOpen(result: RuntimeFileOpenResult): string {
  return `Opened ${result.relativePath}.`
}

function formatFileDiff(result: RuntimeFileOpenResult): string {
  return `Opened diff for ${result.relativePath}.`
}

export const FILE_HANDLERS: Record<string, CommandHandler> = {
  'file host': async (ctx) => {
    const download = getOptionalStringFlag(ctx.flags, 'download')
    const entry = getOptionalStringFlag(ctx.flags, 'entry')
    const worktree = await getFileWorktreeSelector(ctx)
    const cite = ctx.flags.get('cite') === true
    if (download !== undefined && !ctx.flags.has('path')) {
      if (cite || entry !== undefined || ctx.flags.get('folder') === true) {
        throw new RuntimeClientError(
          'invalid_argument',
          '--download without an HTML page cannot be combined with --entry, --folder or --cite.'
        )
      }
      const direct = await ctx.client.call<HtmlPreviewLink>('files.hostHtml', {
        worktree,
        relativePath: await resolveFilePath(ctx, worktree, download),
        downloadOnly: true
      })
      printResult(direct, ctx.json, (link) => link.url)
      return
    }
    const path = getRequiredStringFlag(ctx.flags, 'path')
    const relativePath = await resolveFilePath(ctx, worktree, path, { allowRoot: true })
    // Explicit opt-in: a bare HTML file serves only its static references; --folder also shares its parent folder.
    const hostFolder = ctx.flags.get('folder') === true
    if (hostFolder && (entry !== undefined || !isHostedHtmlPath(relativePath))) {
      throw new RuntimeClientError(
        'invalid_argument',
        '--folder requires an HTML file path and cannot be combined with --entry.'
      )
    }
    const slash = relativePath.lastIndexOf('/')
    const response = await ctx.client.call<HtmlPreviewLink>('files.hostHtml', {
      worktree,
      relativePath: hostFolder ? (slash === -1 ? '' : relativePath.slice(0, slash)) : relativePath,
      entry: hostFolder ? relativePath.slice(slash + 1) : entry,
      ...(download === undefined
        ? {}
        : { downloads: [await resolveFilePath(ctx, worktree, download)] }),
      ...(cite ? { cite: true } : {})
    })
    printResult(response, ctx.json, (link) => link.url)
  },
  'file host-list': async (ctx) => {
    const response = await ctx.client.call<HtmlPreviewLink[]>('files.listHtmlPreviews')
    printResult(response, ctx.json, (links) =>
      links.length
        ? links.map((link) => [link.id, link.expiresAt, link.url].join('\t')).join('\n')
        : 'No active HTML previews.'
    )
  },
  'file unhost': async (ctx) => {
    const id = getRequiredStringFlag(ctx.flags, 'id')
    const response = await ctx.client.call<{ revoked: boolean }>('files.unhostHtml', { id })
    printResult(response, ctx.json, (result) =>
      result.revoked ? 'Preview revoked.' : 'Preview already inactive.'
    )
  },
  'file open': async (ctx) => {
    const path = getRequiredStringFlag(ctx.flags, 'path')
    const position = getFileOpenPosition(ctx.flags)
    const worktree = await getFileWorktreeSelector(ctx)
    const relativePath = await resolveFilePath(ctx, worktree, path)
    const result = await callFileOpen(ctx, 'files.open', {
      worktree,
      relativePath,
      navigation: getFileOpenNavigation(ctx.flags),
      ...position
    })
    requireOpened(result.result, relativePath)
    printResult(result, ctx.json, formatFileOpen)
  },
  'file diff': async (ctx) => {
    const path = getRequiredStringFlag(ctx.flags, 'path')
    const staged = ctx.flags.get('staged') === true
    const worktree = await getFileWorktreeSelector(ctx)
    const relativePath = await resolveFilePath(ctx, worktree, path)
    const oldPath = staged ? await readStagedRenameSource(ctx, worktree, relativePath) : undefined
    const result = await callFileOpen(ctx, 'files.openDiff', {
      worktree,
      relativePath,
      staged,
      navigation: getFileOpenNavigation(ctx.flags),
      oldPath,
      matchTrackedLetterCase: true
    })
    requireOpened(result.result, `diff for ${relativePath}`)
    printResult(result, ctx.json, formatFileDiff)
  },
  'file open-changed': async (ctx) => {
    const mode = getOpenChangedMode(ctx.flags)
    const selector = await getFileWorktreeSelector(ctx)
    const { worktree, status, readError } = await readFileChanges(ctx.client, selector)
    if (readError) {
      throw new RuntimeClientError('runtime_error', readError)
    }
    const opened: FileOpenRecord[] = []
    const skipped: FileOpenRecord[] = []
    const openedEditPaths = new Set<string>()
    // Apply focus to the first successful open only.
    let navigation = getFileOpenNavigation(ctx.flags)
    const openWithFocusOnce = async (
      open: () => Promise<FileOpenRecord>
    ): Promise<FileOpenRecord> => {
      const record = await open()
      if (record.opened) {
        navigation = 'caller'
      }
      return record
    }

    for (const entry of status.result.entries) {
      if (mode === 'edit' || mode === 'both') {
        const editSkipReason = canOpenEntryForEdit(entry)
        if (editSkipReason) {
          skipped.push({
            path: entry.path,
            mode: 'edit',
            opened: false,
            skipped: true,
            reason: editSkipReason
          })
        } else if (!openedEditPaths.has(entry.path)) {
          openedEditPaths.add(entry.path)
          const record = await openWithFocusOnce(() =>
            openFileEdit(ctx, worktree, entry.path, navigation)
          )
          const records = record.opened ? opened : skipped
          records.push(record)
        }
      }

      if (mode === 'diff' || mode === 'both') {
        const staged = entry.area === 'staged'
        if (entry.conflictStatus === 'unresolved') {
          skipped.push({
            path: entry.path,
            mode: 'diff',
            staged,
            opened: false,
            skipped: true,
            reason: 'unresolved conflict may not have a single diff target'
          })
        } else {
          const record = await openWithFocusOnce(() =>
            openFileDiff(ctx, worktree, entry.path, staged, navigation, stagedRenameSource(entry))
          )
          const records = record.opened ? opened : skipped
          records.push(record)
        }
      }
    }

    printResult(
      {
        ...status,
        result: {
          worktree: selector,
          mode,
          opened,
          skipped,
          totalChanged: status.result.entries.length
        }
      },
      ctx.json,
      formatOpenChangedResult
    )
  }
}
