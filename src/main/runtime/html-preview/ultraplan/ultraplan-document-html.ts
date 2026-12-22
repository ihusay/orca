// The readable half of a review file: static plan, comments and the inert JSON data block.
import type {
  UltraplanBlock,
  UltraplanDocument,
  UltraplanSpan
} from '../../../../shared/file-preview/ultraplan-contract'

export const DATA_OPEN = '<script type="application/json" id="ultraplan-data">'
export const DATA_CLOSE = '</script>'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Inert inside <script type="application/json">: no "</script", "<!--" or line separators survive.
export function inlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function renderSpans(spans: UltraplanSpan[]): string {
  return spans
    .map((span) => {
      let html = escapeHtml(span.text).replace(/\n/g, '<br>')
      if (span.code) {
        html = `<code>${html}</code>`
      }
      if (span.b) {
        html = `<strong>${html}</strong>`
      }
      if (span.i) {
        html = `<em>${html}</em>`
      }
      if (span.s) {
        html = `<s>${html}</s>`
      }
      if (span.href) {
        html = `<a href="${escapeHtml(span.href)}" rel="noreferrer">${html}</a>`
      }
      return html
    })
    .join('')
}

function renderBlock(block: UltraplanBlock): string {
  switch (block.type) {
    case 'heading':
      return `<h${block.level}>${renderSpans(block.spans)}</h${block.level}>`
    case 'paragraph':
      return `<p>${renderSpans(block.spans)}</p>`
    case 'quote':
      return `<blockquote>${renderSpans(block.spans)}</blockquote>`
    case 'item':
      return `<p class="item" style="margin-left:${block.depth * 1.5 + 1}em">${escapeHtml(block.ordered ? block.marker : '\u2022')} ${renderSpans(block.spans)}</p>`
    case 'code':
      return `<pre><code>${escapeHtml(block.text)}</code></pre>`
    case 'table':
      return `<table>${block.rows
        .map(
          (row, index) =>
            `<tr>${row.map((cell) => (index === 0 ? `<th>${renderSpans(cell)}</th>` : `<td>${renderSpans(cell)}</td>`)).join('')}</tr>`
        )
        .join('')}</table>`
    case 'rule':
      return '<hr>'
  }
}

/** Plain text of a block in the reader's coordinates (table cells concatenate in order). */
export function blockText(block: UltraplanBlock): string {
  switch (block.type) {
    case 'code':
      return block.text
    case 'rule':
      return ''
    case 'table':
      return block.rows.map((row) => row.map((cell) => spansText(cell)).join('')).join('')
    case 'heading':
    case 'item':
    case 'paragraph':
    case 'quote':
      return spansText(block.spans)
  }
}

function spansText(spans: UltraplanSpan[]): string {
  return spans.map((span) => span.text).join('')
}

export function renderDocumentHtml(document: UltraplanDocument): string {
  const comments = document.comments
    .map((comment) => {
      const quote = comment.anchor
        ? `<blockquote>${escapeHtml(comment.anchor.quote)}</blockquote>`
        : ''
      return `<li><strong>${escapeHtml(comment.author)}</strong> <time>${escapeHtml(comment.createdAt)}</time>${quote}<p>${escapeHtml(comment.text).replace(/\n/g, '<br>')}</p></li>`
    })
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(document.title)}</title>
<style>body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui,sans-serif;color:#1f2328}pre{overflow:auto;padding:.75rem;background:#f6f8fa;border-radius:6px}code{font-family:ui-monospace,monospace;font-size:.9em}blockquote{margin:.5rem 0;padding-left:.75rem;border-left:3px solid #d0d7de;color:#59636e}table{border-collapse:collapse}th,td{padding:.25rem .5rem;border:1px solid #d0d7de}.item{margin:.25rem 0}.meta{color:#59636e;font-size:.9em}</style>
</head>
<body>
<h1>${escapeHtml(document.title)}</h1>
<p class="meta">Ultraplan review &middot; ${document.state === 'collected' ? 'collected' : 'open for comments'} &middot; revision ${document.revision}</p>
${document.blocks.map(renderBlock).join('\n')}
<h2>Comments (${document.comments.length})</h2>
<ol>
${comments}
</ol>
${DATA_OPEN}${inlineJson(document)}${DATA_CLOSE}
</body>
</html>
`
}
