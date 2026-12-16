import type { RootContent } from 'hast'
import { isHostedHtmlPath } from '../../../shared/file-preview/html-host'
import { previewContentType } from './html-preview-path'

// Single-page links only expose static dependencies found in documents actually served.
export async function previewAssets(path: string, source: string): Promise<Set<string>> {
  const base = new URL(
    path.split('/').map(encodeURIComponent).join('/'),
    'https://preview.invalid/files/'
  )
  const result = new Set<string>()
  function add(value: unknown): void {
    if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes('\\')) {
      return
    }
    try {
      const url = new URL(value, base)
      if (url.origin !== base.origin || !url.pathname.startsWith('/files/')) {
        return
      }
      const file = decodeURIComponent(url.pathname.slice('/files/'.length))
      if (!isHostedHtmlPath(file) && previewContentType(file)) {
        result.add(file)
      }
    } catch {
      // Malformed references grant no access.
    }
  }

  function css(text: string): void {
    for (const match of text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(/(?:url\(\s*|@import\s+)(?:"([^"]+)"|'([^']+)'|([^\s)]+))/gi)) {
      add(match[1] ?? match[2] ?? match[3])
    }
  }

  async function javascript(text: string): Promise<void> {
    const { init, parse } = await import('es-module-lexer')
    try {
      await init()
      const [imports] = parse(text)
      for (const item of imports) {
        if (item.specifier?.startsWith('.')) {
          add(item.specifier)
        }
      }
    } catch {
      // Invalid JavaScript should not prevent displaying the page.
    }
  }

  if (isHostedHtmlPath(path)) {
    const { fromHtmlIsomorphic } = await import('hast-util-from-html-isomorphic')
    const stack: RootContent[] = [...fromHtmlIsomorphic(source).children]
    while (stack.length) {
      const node = stack.pop()
      if (node?.type !== 'element') {
        continue
      }
      for (const child of node.children) {
        stack.push(child)
      }
      const attrs = node.properties
      if (['img', 'source', 'script', 'audio', 'video', 'track', 'input'].includes(node.tagName)) {
        add(attrs.src)
      }
      if (node.tagName === 'video') {
        add(attrs.poster)
      }
      const resourceLink =
        node.tagName === 'link' &&
        Array.isArray(attrs.rel) &&
        attrs.rel.some((rel) =>
          [
            'stylesheet',
            'icon',
            'preload',
            'modulepreload',
            'manifest',
            'apple-touch-icon'
          ].includes(String(rel).toLowerCase())
        )
      if (resourceLink || node.tagName === 'image' || node.tagName === 'use') {
        add(attrs.href)
      }
      if (typeof attrs.srcSet === 'string') {
        for (const candidate of attrs.srcSet.split(',')) {
          add(candidate.trim().split(/\s+/)[0])
        }
      }
      if (typeof attrs.style === 'string') {
        css(attrs.style)
      }
      const child = node.children[0]
      if (child?.type === 'text') {
        if (node.tagName === 'style') {
          css(child.value)
        } else if (node.tagName === 'script' && attrs.type === 'module') {
          await javascript(child.value)
        }
      }
    }
  } else if (/\.css$/i.test(path)) {
    css(source)
  } else {
    await javascript(source)
  }
  return result
}
