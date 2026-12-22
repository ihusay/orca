import type { RequestListener, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { readNodeFileHandleWithinLimit } from '#shared/file-content/node-bounded-file-reader'
import { DOC_PREVIEW_MAX_TEXT_BYTES } from '#shared/document-preview/doc-preview-file-access'
import { HTML_PREVIEW_ID, isHostedHtmlPath } from '#shared/file-preview/html-host'
import { previewAssets } from './html-preview-assets'
import { CITE_ROUTE, handleCite, injectCite } from './html-preview-cite'
import { openPreviewFile, previewContentType } from './html-preview-path'
import type { HtmlPreviewRegistry } from './html-preview-registry'
import { ULTRAPLAN_ROUTE } from '#shared/file-preview/ultraplan-contract'

export function withHtmlPreviews(
  registry: HtmlPreviewRegistry,
  fallback: RequestListener
): RequestListener {
  return (request, response) => {
    const path = request.url?.split('?', 1)[0] ?? ''
    const prefix =
      registry.prefix && path.startsWith(registry.prefix) ? registry.prefix : '/preview/'
    if (!path.startsWith(prefix)) {
      fallback(request, response)
      return
    }
    const [route, query = ''] = (request.url ?? '').slice(prefix.length).split('?', 2)
    if (route === ULTRAPLAN_ROUTE || route.startsWith(`${ULTRAPLAN_ROUTE}/`)) {
      // Plan reviews run Orca's own reader (not agent HTML), so they get a strict policy instead of the sandbox.
      registry.ultraplan.handle(request, response, route, query)
      return
    }
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader(
      'Content-Security-Policy',
      "sandbox allow-scripts; object-src 'none'; frame-ancestors 'none'"
    )
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('X-Robots-Tag', 'noindex, nofollow')
    const [citeId, citeSegment] = route.split('/')
    if (citeSegment === CITE_ROUTE && route.split('/').length === 2) {
      const preview = HTML_PREVIEW_ID.test(citeId) ? registry.get(citeId) : undefined
      if (preview && (request.method === 'GET' || request.method === 'POST')) {
        void handleCite(preview, request, response, new URLSearchParams(query))
        return
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    void serve(
      registry,
      path.slice(prefix.length),
      request.method === 'HEAD',
      response,
      prefix
    ).catch(() => {
      if (response.headersSent) {
        response.destroy()
      } else if (!response.destroyed) {
        response.writeHead(404).end()
      }
    })
  }
}

async function serve(
  registry: HtmlPreviewRegistry,
  route: string,
  head: boolean,
  response: ServerResponse,
  prefix: string
): Promise<void> {
  const [id, ...segments] = route.split('/')
  const preview = HTML_PREVIEW_ID.test(id) && registry.get(id)
  if (!preview || /%2f/i.test(route)) {
    response.writeHead(404).end()
    return
  }
  const path = decodeURIComponent(segments.join('/'))
  const download = preview.downloads?.has(path) === true
  const type = download ? 'application/octet-stream' : previewContentType(path)
  if (!type) {
    response.writeHead(404).end()
    return
  }
  const { handle, stats } = await openPreviewFile(preview, path)
  try {
    const html = isHostedHtmlPath(path)
    let bytes: Buffer | undefined
    const cite = preview.cite === true && html && !download
    // A download streams whole at any size; only a page's own files are read for their references.
    const references = !download && (html || /\.(?:css|m?js)$/i.test(path))
    if (!head && ((preview.assets && references) || cite)) {
      bytes = (await readNodeFileHandleWithinLimit(handle, DOC_PREVIEW_MAX_TEXT_BYTES)).buffer
    }
    if (bytes && preview.assets && references) {
      const assets = await previewAssets(path, bytes.toString('utf8'))
      if (html) {
        preview.assets = assets
      } else if (preview.assets.has(path)) {
        for (const asset of assets) {
          preview.assets.add(asset)
        }
      }
    }
    if (response.destroyed || registry.get(id) !== preview) {
      response.writeHead(404).end()
      return
    }
    // Sandboxed modules, fonts and fetch() use an opaque origin.
    response.setHeader('Access-Control-Allow-Origin', 'null')
    response.setHeader('Content-Type', type)
    if (download) {
      response.setHeader('Content-Disposition', attachmentDisposition(path))
    } else if (preview.downloads?.size) {
      // Sandboxed pages may only start downloads when the link owner granted one.
      response.setHeader(
        'Content-Security-Policy',
        "sandbox allow-scripts allow-downloads; object-src 'none'; frame-ancestors 'none'"
      )
    }
    if (bytes && cite) {
      bytes = injectCite(bytes, `${prefix}${id}/${CITE_ROUTE}`, path)
    }
    if (!(head && cite)) {
      response.setHeader('Content-Length', bytes?.length ?? stats.size)
    }
    if (html && !head) {
      response.once('finish', () => registry.renew(preview))
    }
    if (head || (bytes?.length ?? stats.size) === 0) {
      response.end()
    } else if (bytes) {
      response.end(bytes)
    } else {
      await pipeline(handle.createReadStream({ autoClose: false, end: stats.size - 1 }), response)
    }
  } finally {
    await handle.close()
  }
}

function attachmentDisposition(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
}
