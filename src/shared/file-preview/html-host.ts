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
