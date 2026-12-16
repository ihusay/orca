import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, sep } from 'node:path'
import { openAuthorizedDocPreviewTarget } from '../../../shared/document-preview/doc-preview-file-access'
import { isHostedHtmlPath } from '../../../shared/file-preview/html-host'
import { IMAGE_FILE_MIME_TYPES } from '../../../shared/file-preview/image-mime-types'
import { FONT_FILE_MIME_TYPES } from '../../../shared/file-preview/font-file-extensions'
import { MEDIA_FILE_MIME_TYPES } from '../../../shared/file-preview/media-mime-types'

const contentTypes: Record<string, string> = {
  ...IMAGE_FILE_MIME_TYPES,
  ...FONT_FILE_MIME_TYPES,
  ...MEDIA_FILE_MIME_TYPES,
  '.avif': 'image/avif',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xhtml': 'application/xhtml+xml',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json'
}

const privateName =
  /^(?:node_modules|(?:package(?:-lock)?|tsconfig(?:\..+)?|jsconfig|auth|credentials|secrets?|service[-_]?account|settings|config)\.json|.+\.config\.m?js)$/i

export function safePreviewPath(path: string): boolean {
  return (
    !/[\\:\0]/.test(path) &&
    path
      .split('/')
      .every(
        (part) =>
          part.length > 0 && !part.startsWith('.') && !/[. ]$/.test(part) && !privateName.test(part)
      )
  )
}

export function previewContentType(path: string): string | undefined {
  return safePreviewPath(path) ? contentTypes[extname(path).toLowerCase()] : undefined
}

export type PreviewFiles = {
  root: string
  entry: string
  assets?: Set<string>
  // Exact files the link owner named with --download; served as attachments only.
  downloads?: Set<string>
  // The link owner asked for in-page comments, saved beside each page as <page>.comment.json.
  cite?: boolean
}

async function folderEntry(root: string): Promise<string> {
  const candidates = (await readdir(root, { withFileTypes: true }))
    .filter((file) => file.isFile() && safePreviewPath(file.name) && isHostedHtmlPath(file.name))
    .map((file) => file.name)
  for (const name of ['index.html', 'index.htm']) {
    if (candidates.includes(name)) {
      return name
    }
  }
  if (candidates.length === 1) {
    return candidates[0]
  }
  throw new Error('Specify --entry with an HTML page inside this folder.')
}

export async function openPreviewFile(files: PreviewFiles, path: string) {
  const download = files.downloads?.has(path) === true
  if (
    !download &&
    (!previewContentType(path) || (files.assets && path !== files.entry && !files.assets.has(path)))
  ) {
    throw new Error('Unavailable preview file')
  }
  const targetPath = join(files.root, path)
  const opened = await openAuthorizedDocPreviewTarget({
    boundaryPath: files.root,
    implicitRootPath: null,
    authorizedRootPaths: [files.root],
    entryPath: join(files.root, files.entry),
    targetPath
  })
  // A link swapped into any segment must never widen the original grant.
  if (opened.canonicalTarget !== targetPath) {
    await opened.handle.close()
    throw new Error('Preview links cannot follow symlinks')
  }
  return opened
}

async function resolveDownloads(
  root: string,
  workspace: string,
  paths: string[]
): Promise<Set<string>> {
  const downloads = new Set<string>()
  for (const path of paths) {
    const name = relative(root, join(workspace, path)).split(sep).join('/')
    if (!name || name.startsWith('..') || !safePreviewPath(name) || isHostedHtmlPath(name)) {
      throw new Error('--download must name a non-HTML file inside the hosted folder')
    }
    const target = join(root, name)
    if ((await realpath(target)) !== target || !(await stat(target)).isFile()) {
      throw new Error('--download must name a regular file, not a symlink')
    }
    downloads.add(name)
  }
  return downloads
}

export async function resolvePreviewFiles(
  workspace: string,
  path: string,
  entry?: string,
  downloadPaths: string[] = [],
  cite = false
): Promise<PreviewFiles> {
  const name = relative(workspace, path).split(sep).join('/')
  if (name && !safePreviewPath(name)) {
    throw new Error('Invalid preview path')
  }
  const canonicalPath = join(await realpath(workspace), name)
  if ((await realpath(canonicalPath)) !== canonicalPath) {
    throw new Error('Preview links cannot follow symlinks')
  }
  const directory = (await stat(canonicalPath)).isDirectory()
  if (entry !== undefined && !directory) {
    throw new Error('--entry requires a folder')
  }
  const files: PreviewFiles = directory
    ? { root: canonicalPath, entry: entry ?? (await folderEntry(canonicalPath)) }
    : { root: dirname(canonicalPath), entry: basename(canonicalPath), assets: new Set() }
  if (!isHostedHtmlPath(files.entry) || !safePreviewPath(files.entry)) {
    throw new Error('Choose a relative .html, .htm or .xhtml entry page')
  }
  const { handle } = await openPreviewFile(files, files.entry)
  await handle.close()
  if (cite) {
    files.cite = true
  }
  if (downloadPaths.length) {
    files.downloads = await resolveDownloads(files.root, await realpath(workspace), downloadPaths)
  }
  return files
}

// Direct-link mode: one named non-HTML file, served as an attachment, with no page or siblings.
export async function resolveDirectDownload(
  workspace: string,
  path: string
): Promise<PreviewFiles> {
  const name = relative(workspace, path).split(sep).join('/')
  if (!name || !safePreviewPath(name) || isHostedHtmlPath(name)) {
    throw new Error('--download must name a non-HTML file inside the workspace')
  }
  const canonicalPath = join(await realpath(workspace), name)
  if ((await realpath(canonicalPath)) !== canonicalPath || !(await stat(canonicalPath)).isFile()) {
    throw new Error('--download must name a regular file, not a symlink')
  }
  const file = basename(canonicalPath)
  const files: PreviewFiles = {
    root: dirname(canonicalPath),
    entry: file,
    assets: new Set(),
    downloads: new Set([file])
  }
  const { handle } = await openPreviewFile(files, file)
  await handle.close()
  return files
}
