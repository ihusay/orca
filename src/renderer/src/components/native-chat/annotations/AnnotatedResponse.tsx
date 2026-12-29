import { useLayoutEffect, useMemo, useRef, useCallback, type ReactNode } from 'react'
import { responseQuoteRange } from '#shared/native-chat/input/quotes/response-quotes'
import { createDomTextSearchHighlights } from '@/lib/text-search/dom-text-search-highlights'
import { useNativeChatAnnotations, type ResponseAnnotation } from './native-chat-annotations'
import { AnnotationBubble } from './AnnotationBubble'
import './annotations.css'

const highlights = createDomTextSearchHighlights({
  match: 'native-chat-annotation',
  active: 'native-chat-annotation-active'
})

export function AnnotatedResponse({
  messageId,
  children
}: {
  messageId: string | undefined
  children: ReactNode
}): React.JSX.Element {
  const draft = useNativeChatAnnotations()
  const items = useMemo(
    () => draft?.items.filter((item) => item.messageId === messageId) ?? [],
    [draft?.items, messageId]
  )
  if (!draft || !messageId) {
    return <>{children}</>
  }
  return (
    <div className="native-chat-annotation-response relative">
      {children}
      {items.length ? <AnnotationRail items={items} /> : null}
    </div>
  )
}

function AnnotationRail({ items }: { items: ResponseAnnotation[] }): React.JSX.Element {
  const rail = useRef<HTMLDivElement>(null)
  const instance = useRef({})
  const ranges = useRef(new Map<string, Range>())
  const preview = useRef<string | null>(null)
  const onPreview = useCallback((id: string, open: boolean) => {
    if (open || preview.current === id) {
      preview.current = open ? id : null
      highlights.setActive(instance.current, open ? ranges.current.get(id) : undefined)
    }
  }, [])
  useLayoutEffect(() => {
    const column = rail.current
    const wrapper = column?.parentElement
    if (!column || !wrapper) {
      return
    }
    const source = wrapper.querySelector<HTMLElement>('[data-native-chat-annotation-source]')
    if (!source) {
      return
    }
    const owner = instance.current
    const byId = ranges.current
    const layout = (): void => {
      byId.clear()
      const content = source.textContent
      for (const item of items) {
        const range = responseQuoteRange(source, content, item.anchor)
        if (range) {
          byId.set(item.id, range)
        }
      }
      highlights.setMatches(owner, [...byId.values()])
      if (preview.current) {
        highlights.setActive(owner, byId.get(preview.current))
      }
      const top = wrapper.getBoundingClientRect().top
      const bubbles = [...column.querySelectorAll<HTMLElement>('[data-annotation-position]')]
      const positions = bubbles.flatMap((bubble, index) => {
        const rect = byId.get(items[index].id)?.getClientRects()[0]
        bubble.hidden = !rect
        return rect ? [{ bubble, height: bubble.offsetHeight, y: rect.top - top }] : []
      })
      // Stack coincident selections in the margin, without covering the next message.
      let bottom = 0
      for (const { bubble, height, y } of positions.sort((a, b) => a.y - b.y)) {
        const position = Math.max(bottom, y)
        bubble.style.top = `${position}px`
        bottom = position + height + 2
      }
      wrapper.style.minHeight = `${bottom}px`
    }
    layout()
    const resize = new ResizeObserver(layout)
    resize.observe(source)
    const changes = new MutationObserver(layout)
    changes.observe(source, { childList: true, subtree: true, characterData: true })
    return () => {
      resize.disconnect()
      changes.disconnect()
      byId.clear()
      highlights.clear(owner)
      wrapper.style.minHeight = ''
    }
  }, [items])
  return (
    <div
      ref={rail}
      data-native-chat-find-skip
      className="absolute inset-y-0 -right-(--annotation-outset) select-none"
    >
      {items.map((item) => (
        <div key={item.id} data-annotation-position className="absolute right-0 flex">
          <AnnotationBubble item={item} onPreview={onPreview} />
        </div>
      ))}
    </div>
  )
}
