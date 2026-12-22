// What the agent receives on collection: comments in plan order, each with its quote and section.
import type {
  UltraplanCollectResult,
  UltraplanDocument
} from '../../../../shared/file-preview/ultraplan-contract'
import { blockText } from './ultraplan-document-html'

export function collectedComments(document: UltraplanDocument): UltraplanCollectResult['comments'] {
  const order = new Map(document.blocks.map((block, index) => [block.id, index]))
  const sectionOf = (blockId: string): string | undefined => {
    for (let index = order.get(blockId) ?? -1; index >= 0; index--) {
      const block = document.blocks[index]
      if (block.type === 'heading') {
        return blockText(block)
      }
    }
    return undefined
  }
  return [...document.comments]
    .sort((a, b) => {
      const ai = a.anchor ? (order.get(a.anchor.startBlock) ?? -1) : -1
      const bi = b.anchor ? (order.get(b.anchor.startBlock) ?? -1) : -1
      return ai - bi || (a.anchor?.startOffset ?? 0) - (b.anchor?.startOffset ?? 0)
    })
    .map((comment) => ({
      id: comment.id,
      author: comment.author,
      text: comment.text,
      createdAt: comment.createdAt,
      ...(comment.anchor
        ? {
            quote: comment.anchor.quote,
            blockId: comment.anchor.startBlock,
            section: sectionOf(comment.anchor.startBlock)
          }
        : {})
    }))
}
