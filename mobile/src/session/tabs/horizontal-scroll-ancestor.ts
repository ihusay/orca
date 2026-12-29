/** Whether a sideways drag from `target` would scroll something inside `root`. Reads layout. */
export function hasHorizontalScrollableAncestor(target: Element, root: HTMLElement): boolean {
  if (!target.isConnected) {
    return false
  }
  for (let node: Element | null = target; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflowX = getComputedStyle(node).overflowX
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return true
      }
    }
  }
  return false
}
