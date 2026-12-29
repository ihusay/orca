/** What a swipe never starts or stops on: a control's labels and any button but a section's title. */
export const UNSELECTABLE_SELECTOR =
  '[data-control-label], :is(button, [role="button"]):not([data-reply-text])'

/** Where the range's own words are drawn. `getClientRects()` also returns the whole box of every
 *  block inside the range, such as a code block with its header. */
export function rangeTextRects(range: Range): DOMRect[] {
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT)
  const words = document.createRange()
  const rects: DOMRect[] = []
  // A lone text node is the walker's root, which nextNode() skips.
  for (
    let node = walker.root instanceof Text ? walker.root : walker.nextNode();
    node;
    node = walker.nextNode()
  ) {
    if (!range.intersectsNode(node) || node.parentElement?.closest(UNSELECTABLE_SELECTOR)) {
      continue
    }
    words.selectNodeContents(node)
    if (node === range.startContainer) {
      words.setStart(node, range.startOffset)
    }
    if (node === range.endContainer) {
      words.setEnd(node, range.endOffset)
    }
    rects.push(...[...words.getClientRects()].filter((rect) => rect.width > 0))
  }
  return rects
}
