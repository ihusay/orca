import type { RefObject } from 'react'

// Native screens draw no DOM text to select.
export function useMobileNativeChatSwipeSelect(
  _source: RefObject<unknown>,
  _swipe: 'sideways' | 'rightward' | null
): void {}
