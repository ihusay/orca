// The review file on disk: a readable, standalone HTML page whose inert JSON block is the source of truth.
import {
  ULTRAPLAN_MAX_AUTHOR,
  ULTRAPLAN_MAX_BLOCKS,
  ULTRAPLAN_MAX_COMMENT_TEXT,
  ULTRAPLAN_MAX_COMMENTS,
  ULTRAPLAN_MAX_QUOTE,
  ULTRAPLAN_MAX_TITLE,
  ULTRAPLAN_REVIEW_ID,
  type UltraplanAnchor,
  type UltraplanBlock,
  type UltraplanComment,
  type UltraplanDocument,
  type UltraplanSpan
} from '../../../../shared/file-preview/ultraplan-contract'
import { safeHref } from './ultraplan-inline'

import { DATA_CLOSE, DATA_OPEN } from './ultraplan-document-html'
import { quoteMatchesPlan } from './ultraplan-anchor'
const BLOCK_ID = /^[A-Za-z0-9_-]{1,64}$/
const COMMENT_ID = /^[A-Za-z0-9_-]{8,64}$/
const MAX_SPAN_TEXT = 64 * 1024

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function str(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.length <= max ? value : undefined
}

function int(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : undefined
}

// Control characters other than tab and newline never belong in names or comments.
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
}

export function validateSpans(value: unknown): UltraplanSpan[] {
  if (!Array.isArray(value) || value.length > 10_000) {
    throw new Error('Invalid plan text')
  }
  return value.map((item) => {
    if (!isRecord(item)) {
      throw new Error('Invalid plan text')
    }
    const text = str(item.text, MAX_SPAN_TEXT)
    if (text === undefined) {
      throw new Error(
        typeof item.text === 'string'
          ? 'A paragraph or table cell is longer than 64K characters; split it.'
          : 'Invalid plan text'
      )
    }
    const span: UltraplanSpan = { text: cleanText(text) }
    for (const mark of ['b', 'i', 's', 'code'] as const) {
      if (item[mark] === true) {
        span[mark] = true
      }
    }
    const href = typeof item.href === 'string' ? safeHref(item.href) : undefined
    if (href) {
      span.href = href
    }
    return span
  })
}

function textSpans(value: unknown): UltraplanSpan[] {
  // Agents may pass a plain string where spans are expected.
  return typeof value === 'string' ? [{ text: cleanText(value) }] : validateSpans(value)
}

export function validateBlocks(value: unknown): UltraplanBlock[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > ULTRAPLAN_MAX_BLOCKS) {
    throw new Error(`A plan needs between 1 and ${ULTRAPLAN_MAX_BLOCKS} blocks.`)
  }
  const ids = new Set<string>()
  return value.map((item, index): UltraplanBlock => {
    if (!isRecord(item)) {
      throw new Error(`Block ${index + 1} is not an object.`)
    }
    const id = item.id === undefined ? `b${index + 1}` : str(item.id, 64)
    if (!id || !BLOCK_ID.test(id) || ids.has(id)) {
      throw new Error(`Block ${index + 1} needs a unique id of letters, digits, _ or -.`)
    }
    ids.add(id)
    const content = item.spans ?? item.text
    switch (item.type) {
      case 'heading':
        return { id, type: 'heading', level: int(item.level, 1, 6) ?? 2, spans: textSpans(content) }
      case 'paragraph':
      case 'quote':
        return { id, type: item.type, spans: textSpans(content) }
      case 'item':
        return {
          id,
          type: 'item',
          ordered: item.ordered === true,
          depth: int(item.depth, 0, 8) ?? 0,
          marker: cleanText(str(item.marker, 12) ?? ''),
          spans: textSpans(content)
        }
      case 'code': {
        const text = str(item.text, MAX_SPAN_TEXT)
        if (text === undefined) {
          throw new Error(
            typeof item.text === 'string'
              ? `Code block ${id} is longer than 64K characters; shorten or split it.`
              : `Code block ${id} needs text.`
          )
        }
        return {
          id,
          type: 'code',
          lang: cleanText(str(item.lang, 32) ?? ''),
          text: cleanText(text)
        }
      }
      case 'table': {
        if (!Array.isArray(item.rows) || item.rows.length > 500) {
          throw new Error(`Table ${id} needs rows.`)
        }
        const rows = item.rows.map((row) => {
          if (!Array.isArray(row) || row.length > 50) {
            throw new Error(`Table ${id} has an invalid row.`)
          }
          return row.map(textSpans)
        })
        return { id, type: 'table', rows }
      }
      case 'rule':
        return { id, type: 'rule' }
      default:
        throw new Error(
          `Block ${id} has an unknown type; use heading, paragraph, quote, item, code, table or rule.`
        )
    }
  })
}

export function validateAnchor(value: unknown, blocks: readonly UltraplanBlock[]): UltraplanAnchor {
  if (!isRecord(value)) {
    throw new Error('Invalid selection')
  }
  const startBlock = str(value.startBlock, 64)
  const endBlock = str(value.endBlock, 64)
  const startOffset = int(value.startOffset, 0, 10_000_000)
  const endOffset = int(value.endOffset, 0, 10_000_000)
  const rawQuote = str(value.quote, ULTRAPLAN_MAX_QUOTE)
  // Validate the stored form, so every accepted anchor survives the next read.
  const quote = rawQuote === undefined ? undefined : cleanText(rawQuote)
  if (
    !startBlock ||
    !endBlock ||
    startOffset === undefined ||
    endOffset === undefined ||
    !quote?.trim()
  ) {
    throw new Error('Invalid selection')
  }
  const anchor = { startBlock, startOffset, endBlock, endOffset, quote }
  if (!quoteMatchesPlan(blocks, anchor)) {
    throw new Error('The quoted text does not match the plan.')
  }
  return anchor
}

export function validateAuthor(value: unknown): string {
  const author = typeof value === 'string' ? cleanText(value).replace(/\s+/g, ' ').trim() : ''
  if (!author || author.length > ULTRAPLAN_MAX_AUTHOR) {
    throw new Error(`Enter a name of 1 to ${ULTRAPLAN_MAX_AUTHOR} characters.`)
  }
  return author
}

export function validateCommentText(value: unknown): string {
  const text = typeof value === 'string' ? cleanText(value).trim() : ''
  if (!text || text.length > ULTRAPLAN_MAX_COMMENT_TEXT) {
    throw new Error(`A comment needs 1 to ${ULTRAPLAN_MAX_COMMENT_TEXT} characters.`)
  }
  return text
}

const COMMENT_OWNER = /^[a-f0-9]{64}$/

export function isCommentId(value: unknown): value is string {
  return typeof value === 'string' && COMMENT_ID.test(value)
}

function validateComments(value: unknown, blocks: readonly UltraplanBlock[]): UltraplanComment[] {
  if (!Array.isArray(value) || value.length > ULTRAPLAN_MAX_COMMENTS) {
    throw new Error('Invalid comments')
  }
  return value.map((item) => {
    if (!isRecord(item) || !isCommentId(item.id) || typeof item.createdAt !== 'string') {
      throw new Error('Invalid comment')
    }
    const comment: UltraplanComment = {
      id: item.id,
      author: validateAuthor(item.author),
      text: validateCommentText(item.text),
      createdAt: item.createdAt.slice(0, 40)
    }
    if (typeof item.editedAt === 'string') {
      comment.editedAt = item.editedAt.slice(0, 40)
    }
    if (item.anchor !== undefined) {
      comment.anchor = validateAnchor(item.anchor, blocks)
    }
    if (typeof item.owner === 'string' && COMMENT_OWNER.test(item.owner)) {
      comment.owner = item.owner
    }
    return comment
  })
}

export function validateDocument(value: unknown): UltraplanDocument {
  if (!isRecord(value) || value.version !== 1) {
    throw new Error('Unsupported review file')
  }
  const reviewId = str(value.reviewId, 48)
  const title = str(value.title, ULTRAPLAN_MAX_TITLE)
  const revision = int(value.revision, 0, Number.MAX_SAFE_INTEGER)
  if (
    !reviewId ||
    !ULTRAPLAN_REVIEW_ID.test(reviewId) ||
    title === undefined ||
    revision === undefined ||
    (value.state !== 'open' && value.state !== 'collected') ||
    typeof value.createdAt !== 'string'
  ) {
    throw new Error('Invalid review file')
  }
  const blocks = validateBlocks(value.blocks)
  const document: UltraplanDocument = {
    version: 1,
    reviewId,
    title: cleanText(title),
    state: value.state,
    revision,
    createdAt: value.createdAt.slice(0, 40),
    blocks,
    comments: validateComments(value.comments, blocks)
  }
  if (typeof value.collectedAt === 'string') {
    document.collectedAt = value.collectedAt.slice(0, 40)
  }
  if (typeof value.series === 'string' && ULTRAPLAN_REVIEW_ID.test(value.series)) {
    document.series = value.series
  }
  if (typeof value.previous === 'string' && ULTRAPLAN_REVIEW_ID.test(value.previous)) {
    document.previous = value.previous
  }
  return document
}

export function parseDocumentHtml(html: string): UltraplanDocument {
  const start = html.lastIndexOf(DATA_OPEN)
  const end = start === -1 ? -1 : html.indexOf(DATA_CLOSE, start + DATA_OPEN.length)
  if (end === -1) {
    throw new Error('Review data is missing')
  }
  return validateDocument(JSON.parse(html.slice(start + DATA_OPEN.length, end)))
}
