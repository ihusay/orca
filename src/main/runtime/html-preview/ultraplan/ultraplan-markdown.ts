// A small Markdown subset for plans: headings, paragraphs, nested lists, quotes, code fences,
// tables and rules, with bold, italic, strike, inline code and http(s) links. Raw HTML stays text.
import { ULTRAPLAN_MAX_BLOCKS, type UltraplanBlock } from '#shared/file-preview/ultraplan-contract'
import { parseInline } from './ultraplan-inline'

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/
// Inside a list item a fence may sit as deep as the item's text.
const LIST_FENCE = /^\s*(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?\s*#*\s*$/
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const QUOTE = /^ {0,3}>\s?(.*)$/
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)*\|?\s*$/

function splitRow(line: string): string[] {
  let row = line.trim()
  if (row.startsWith('|')) {
    row = row.slice(1)
  }
  if (row.endsWith('|') && !row.endsWith('\\|')) {
    row = row.slice(0, -1)
  }
  const cells: string[] = []
  let cell = ''
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '\\' && row[i + 1] === '|') {
      cell += '|'
      i++
    } else if (row[i] === '|') {
      cells.push(cell.trim())
      cell = ''
    } else {
      cell += row[i]
    }
  }
  cells.push(cell.trim())
  return cells
}

function indentWidth(text: string): number {
  let width = 0
  for (const char of text) {
    if (char === ' ') {
      width++
    } else if (char === '\t') {
      width += 4 - (width % 4)
    } else {
      break
    }
  }
  return width
}

/** Remove up to `width` columns of leading whitespace. */
function dedent(line: string, width: number): string {
  let column = 0
  let index = 0
  while (index < line.length && column < width && (line[index] === ' ' || line[index] === '\t')) {
    column = indentWidth(line.slice(0, ++index))
  }
  return ' '.repeat(Math.max(0, column - width)) + line.slice(index)
}

/** Parse Markdown into review blocks; the first level-one heading becomes the title when none is given. */
export function parsePlanMarkdown(markdown: string): { title?: string; blocks: UltraplanBlock[] } {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const blocks: UltraplanBlock[] = []
  let title: string | undefined
  const id = () => `b${blocks.length + 1}`
  const listIndents: number[] = []
  let i = 0
  let itemTextIndent = 0
  const fenceOf = (line: string) =>
    FENCE.exec(line) ??
    (listIndents.length && indentWidth(line) <= itemTextIndent + 3 ? LIST_FENCE.exec(line) : null)
  const isBlockStart = (line: string) =>
    fenceOf(line) !== null ||
    HEADING.test(line) ||
    RULE.test(line) ||
    ITEM.test(line) ||
    QUOTE.test(line) ||
    (line.includes('|') &&
      TABLE_SEPARATOR.test(lines[i + 1] ?? '') &&
      !line.trim().startsWith('```'))

  while (i < lines.length) {
    if (blocks.length >= ULTRAPLAN_MAX_BLOCKS) {
      throw new Error(`A plan may have at most ${ULTRAPLAN_MAX_BLOCKS} blocks.`)
    }
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const fence = fenceOf(line)
    if (fence) {
      const marker = fence[1]
      const indent = indentWidth(line)
      const body: string[] = []
      i++
      while (
        i < lines.length &&
        !new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`).test(dedent(lines[i], indent))
      ) {
        body.push(dedent(lines[i], indent))
        i++
      }
      i++
      if (indent === 0) {
        listIndents.length = 0
      }
      blocks.push({ id: id(), type: 'code', lang: fence[2].slice(0, 32), text: body.join('\n') })
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      i++
      listIndents.length = 0
      const text = heading[2] ?? ''
      if (heading[1].length === 1 && title === undefined && blocks.length === 0) {
        title = parseInline(text)
          .map((span) => span.text)
          .join('')
        continue
      }
      blocks.push({ id: id(), type: 'heading', level: heading[1].length, spans: parseInline(text) })
      continue
    }
    if (RULE.test(line)) {
      i++
      listIndents.length = 0
      blocks.push({ id: id(), type: 'rule' })
      continue
    }
    if (line.includes('|') && TABLE_SEPARATOR.test(lines[i + 1] ?? '')) {
      const rows = [splitRow(line)]
      i += 2
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i]))
        i++
      }
      listIndents.length = 0
      blocks.push({
        id: id(),
        type: 'table',
        rows: rows.map((row) => row.map((cell) => parseInline(cell)))
      })
      continue
    }
    const quote = QUOTE.exec(line)
    if (quote) {
      const body: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) {
        body.push(QUOTE.exec(lines[i])![1])
        i++
      }
      listIndents.length = 0
      // Blank quote lines split paragraphs inside one quote.
      for (const paragraph of body.join('\n').split(/\n\s*\n/)) {
        if (paragraph.trim()) {
          blocks.push({ id: id(), type: 'quote', spans: parseInline(joinLines(paragraph)) })
        }
      }
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      const indent = indentWidth(item[1])
      while (listIndents.length && indent < listIndents.at(-1)!) {
        listIndents.pop()
      }
      if (!listIndents.length || indent > listIndents.at(-1)! + 1) {
        listIndents.push(indent)
      }
      const markerWidth = line.length - item[3].length - item[1].length
      itemTextIndent = indent + markerWidth
      // An item that opens with a fence is that code block.
      if (FENCE.test(item[3])) {
        lines[i] = ' '.repeat(itemTextIndent) + item[3]
        continue
      }
      const depth = Math.min(listIndents.length - 1, 8)
      const content = [item[3]]
      i++
      // Lazy continuation lines belong to the item until a blank line or another block.
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
        content.push(lines[i].trimStart())
        i++
      }
      const ordered = /\d/.test(item[2])
      blocks.push({
        id: id(),
        type: 'item',
        ordered,
        depth,
        marker: ordered ? item[2].replace(')', '.') : '',
        spans: parseInline(joinLines(content.join('\n')))
      })
      continue
    }
    const content = [line.trimStart()]
    i++
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      content.push(lines[i].trimStart())
      i++
    }
    if (!/^\s/.test(line)) {
      listIndents.length = 0
    }
    blocks.push({ id: id(), type: 'paragraph', spans: parseInline(joinLines(content.join('\n'))) })
  }
  return { title, blocks }
}

// Soft line breaks render as spaces; a trailing double space or backslash keeps the break.
function joinLines(text: string): string {
  return text
    .split('\n')
    .map((line, index, all) =>
      index < all.length - 1 && (/ {2,}$/.test(line) || line.endsWith('\\'))
        ? `${line.replace(/(?: {2,}|\\)$/, '')}\n`
        : index < all.length - 1
          ? `${line} `
          : line
    )
    .join('')
    .trimEnd()
}
