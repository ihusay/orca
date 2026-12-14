import { useEffect, useRef, useState } from 'react'
import { MessageCircleMore, Pencil, X, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { Popover, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { AnnotationQuote, AnnotationPanel } from './AnnotationEditor'
import { useNativeChatAnnotations, type ResponseAnnotation } from './native-chat-annotations'

type BubbleMode = 'closed' | 'hover' | 'pinned' | { editing: ResponseAnnotation }

export function AnnotationBubble({
  item,
  scopeKey,
  onPreview
}: {
  item?: ResponseAnnotation
  scopeKey?: string
  onPreview?: (id: string, active: boolean) => void
}): React.JSX.Element | null {
  const draft = useNativeChatAnnotations(scopeKey)
  return draft?.items.length ? (
    <Bubble key={draft.key} draft={draft} item={item} onPreview={onPreview} />
  ) : null
}

function Bubble({
  draft,
  item,
  onPreview
}: {
  draft: NonNullable<ReturnType<typeof useNativeChatAnnotations>>
  item?: ResponseAnnotation
  onPreview?: (id: string, active: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [mode, setMode] = useState<BubbleMode>('closed')
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const [marker, setMarker] = useState<DOMRect>()
  const trigger = useRef<HTMLButtonElement>(null)
  const timer = useRef<number>(undefined)
  const clearTimer = (): void => window.clearTimeout(timer.current)
  useEffect(() => clearTimer, [])
  // Reopen the preview only after a save. Dismissing an editor must leave focus where the user moved it.
  if (typeof mode === 'object' && !draft.editing) {
    const saved = draft.items.find(({ id }) => id === mode.editing.id)
    setMode(saved && saved !== mode.editing ? 'pinned' : 'closed')
  }
  const open = mode !== 'closed'
  const active = open || keyboardFocus
  useEffect(() => {
    if (!item || !active || !onPreview) {
      return
    }
    onPreview(item.id, true)
    return () => onPreview(item.id, false)
  }, [item, onPreview, active])
  const close = (): void => {
    clearTimer()
    setMode('closed')
  }
  const show = (next: 'hover' | 'pinned'): void => {
    if (item) {
      setMarker(trigger.current?.getBoundingClientRect())
    }
    setMode(next)
  }
  const hover = {
    onPointerEnter: (event: React.PointerEvent) => {
      clearTimer()
      if (event.pointerType === 'mouse' && !event.buttons && !open && !draft.editing) {
        timer.current = window.setTimeout(() => show('hover'), 150)
      }
    },
    onPointerLeave: () => {
      clearTimer()
      if (mode === 'hover') {
        timer.current = window.setTimeout(close, 220)
      }
    }
  }
  const count = draft.items.length
  const number = item ? draft.items.indexOf(item) + 1 : null
  const label = item
    ? t('components.native-chat.annotations.number', 'Annotation {{number}}', { number })
    : count === 1
      ? t('components.native-chat.annotations.single', '1 annotation')
      : t('components.native-chat.annotations.count', '{{count}} annotations', { count })
  const edit = t('components.native-chat.annotations.edit', 'Edit annotation')
  const remove = t('components.native-chat.annotations.remove', 'Remove annotation')
  const items = item ? [item] : draft.items
  return (
    <Popover
      open={open && !draft.editing}
      onOpenChange={(next) => {
        clearTimer()
        if (next && !draft.editing) {
          show('pinned')
        } else {
          close()
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          ref={trigger}
          {...hover}
          data-active={item && active ? true : undefined}
          onFocus={(event) => setKeyboardFocus(event.currentTarget.matches(':focus-visible'))}
          onBlur={() => setKeyboardFocus(false)}
          onClick={(event) => {
            if (draft.editing) {
              event.preventDefault()
            } else if (mode === 'hover') {
              event.preventDefault()
              clearTimer()
              setMode('pinned')
            }
          }}
          size={item ? 'pill-compact' : 'pill'}
          variant={item ? 'chat-annotation' : 'secondary-pill'}
          className={item ? undefined : 'mx-2 my-1'}
          aria-label={label}
        >
          {number === null || number < 10 ? (
            <MessageCircleMore
              className={cn('size-3.5', item && 'hidden @min-[512px]/native-chat-scroll:block')}
              aria-hidden
            />
          ) : null}
          {number ?? label}
        </Button>
      </PopoverTrigger>
      <AnnotationPanel
        {...hover}
        align={item ? 'end' : 'start'}
        // Keep neighboring numbers reachable when the preview flips below its trigger.
        alignOffset={marker ? marker.width + 4 : 0}
        style={marker ? { maxWidth: Math.max(192, marker.left - 12) } : undefined}
        aria-label={label}
        data-focus-behavior={mode === 'hover' ? 'page' : undefined}
        onOpenAutoFocus={(event) => {
          if (mode === 'hover') {
            event.preventDefault()
          }
        }}
      >
        <div className="divide-y divide-border">
          {items.map((entry) => (
            <div key={entry.id} className="space-y-1.5 py-2 first:pt-0 last:pb-0">
              <div className="flex items-center gap-1">
                <span className="mr-auto text-xs font-medium">
                  {t('components.native-chat.annotations.number', 'Annotation {{number}}', {
                    number: draft.items.indexOf(entry) + 1
                  })}
                </span>
                <AnnotationAction
                  label={edit}
                  icon={Pencil}
                  onClick={() => {
                    const button = trigger.current?.getBoundingClientRect()
                    if (!button) {
                      return
                    }
                    clearTimer()
                    setMode({ editing: entry })
                    draft.setEditor({
                      item: entry,
                      comment: entry.comment,
                      origin: item ? 'source' : 'composer',
                      button
                    })
                  }}
                />
                <AnnotationAction
                  label={remove}
                  icon={X}
                  onClick={() => {
                    draft.remove(entry.id)
                    if (items.length === 1) {
                      close()
                    }
                  }}
                />
              </div>
              <AnnotationQuote text={entry.text} />
              {entry.comment ? (
                <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {entry.comment}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </AnnotationPanel>
    </Popover>
  )
}

function AnnotationAction({
  label,
  icon: Icon,
  onClick
}: {
  label: string
  icon: LucideIcon
  onClick: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon-xs" variant="ghost-muted-inset" aria-label={label} onClick={onClick}>
          <Icon className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
