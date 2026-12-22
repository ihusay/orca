// The server's view of a reader selection: block text sliced at UTF-16 offsets, blocks joined by newlines.
import {
  ULTRAPLAN_MAX_QUOTE,
  type UltraplanAnchor,
  type UltraplanBlock
} from '../../../../shared/file-preview/ultraplan-contract'
import { blockText } from './ultraplan-document-html'

export function anchoredText(
  blocks: readonly UltraplanBlock[],
  anchor: Omit<UltraplanAnchor, 'quote'>
): string | undefined {
  const start = blocks.findIndex((block) => block.id === anchor.startBlock)
  const end = blocks.findIndex((block) => block.id === anchor.endBlock)
  if (start === -1 || end < start) {
    return undefined
  }
  const parts: string[] = []
  for (let index = start; index <= end; index++) {
    const text = blockText(blocks[index])
    const from = index === start ? anchor.startOffset : 0
    const to = index === end ? anchor.endOffset : text.length
    if (from > text.length || to > text.length || to < from) {
      return undefined
    }
    if (to > from) {
      parts.push(text.slice(from, to))
    }
  }
  return parts.join('\n')
}

/** A guest's quote must be the plan text it claims to anchor; long quotes may be a capped prefix. */
export function quoteMatchesPlan(
  blocks: readonly UltraplanBlock[],
  anchor: UltraplanAnchor
): boolean {
  const text = anchoredText(blocks, anchor)
  return (
    text !== undefined &&
    (text === anchor.quote ||
      (anchor.quote.length >= ULTRAPLAN_MAX_QUOTE - 1 && text.startsWith(anchor.quote)))
  )
}
