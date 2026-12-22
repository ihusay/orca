import type { HtmlPreviewLink } from '../../shared/file-preview/html-host'
import { isHostedHtmlPath } from '../../shared/file-preview/html-host'
import type { HandlerContext } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { resolveFilePath } from './file-open-path'
import { hostUltraplan } from './file-ultraplan'
import { getFileWorktreeSelector } from './file-worktree-selector'

export async function hostFile(ctx: HandlerContext): Promise<void> {
  if (ctx.flags.get('ultraplan') === true) {
    await hostUltraplan(ctx)
    return
  }
  for (const flag of ['stdin', 'title', 'session', 'revises']) {
    if (ctx.flags.has(flag)) {
      throw new RuntimeClientError('invalid_argument', `--${flag} requires --ultraplan.`)
    }
  }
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
}
