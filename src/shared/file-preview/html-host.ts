export const HTML_PREVIEW_ID = /^[a-f0-9]{48}$/

export function isHostedHtmlPath(path: string): boolean {
  return /\.(?:html?|xhtml)$/i.test(path)
}

export type HtmlPreviewLink = {
  id: string
  url: string
  entry: string
  expiresAt: string
  ttlSeconds: number
}

/** Host the page's folder so runtime requests (fetch, XHR) for sibling files resolve; a single-file link only serves static references. */
export function htmlFolderPreview(relativePath: string): { relativePath: string; entry: string } {
  const slash = relativePath.lastIndexOf('/')
  return slash === -1
    ? { relativePath: '', entry: relativePath }
    : { relativePath: relativePath.slice(0, slash), entry: relativePath.slice(slash + 1) }
}
