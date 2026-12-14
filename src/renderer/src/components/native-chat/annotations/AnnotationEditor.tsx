import { useState, type ComponentProps } from 'react'
import { PopoverContent } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { preventOutsideDismissWhenDirty } from '@/lib/overlay-interaction/outside-dismiss-guard'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useTranslate } from '@/i18n/use-translate'
import { stripNativeChatAddedText } from '../composer/controls/native-chat-hidden-characters'
import type { ResponseAnnotation } from './native-chat-annotations'

export function AnnotationPanel({
  children,
  dirty = false,
  ...props
}: ComponentProps<typeof PopoverContent> & { dirty?: boolean }): React.JSX.Element {
  return (
    <PopoverContent
      {...props}
      side="top"
      collisionPadding={8}
      className="w-80 max-w-[calc(100vw-1rem)]"
      onInteractOutside={preventOutsideDismissWhenDirty(() => dirty)}
      onCloseAutoFocus={(event) => event.preventDefault()}
    >
      <div className="scrollbar-sleek max-h-(--radix-popover-content-available-height) overflow-y-auto p-3">
        {children}
      </div>
    </PopoverContent>
  )
}

export function AnnotationQuote({ text }: { text: string }): React.JSX.Element {
  return (
    <blockquote className="scrollbar-sleek max-h-28 overflow-y-auto border-l-2 border-border pl-2 text-xs whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
      {text}
    </blockquote>
  )
}

export function AnnotationEditor({
  item,
  scopeKey,
  adding,
  dirty,
  onChange,
  onSave,
  onCancel
}: {
  item: ResponseAnnotation
  scopeKey: string
  adding: boolean
  dirty: boolean
  onChange: (comment: string) => void
  onSave: (item: ResponseAnnotation) => boolean
  onCancel: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [failed, setFailed] = useState(false)
  const placeholder = t(
    'components.native-chat.annotations.placeholder',
    'Add a comment (optional)'
  )
  const save = (): void => {
    const text = stripNativeChatAddedText(scopeKey, item.text).trim()
    const comment = stripNativeChatAddedText(scopeKey, item.comment).trim()
    if (!text || !onSave({ ...item, text, comment })) {
      setFailed(true)
    }
  }
  return (
    <div className="space-y-2">
      <AnnotationQuote text={item.text} />
      <Textarea
        autoFocus
        aria-label={placeholder}
        placeholder={placeholder}
        className="max-h-48 resize-none"
        value={item.comment}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          // Enter that picks an IME candidate belongs to the word being typed.
          if (event.key === 'Enter' && !event.shiftKey && !isImeOwnedKeyboardEvent(event)) {
            event.preventDefault()
            save()
          }
        }}
      />
      {dirty ? (
        <p role="status" className="text-xs text-muted-foreground">
          {t(
            'components.native-chat.annotations.unsaved',
            'Save or cancel the annotation before sending.'
          )}
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          {t(
            'components.native-chat.annotations.saveFailed',
            "Couldn't save the annotation. Try again."
          )}
        </p>
      ) : null}
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="xs" onClick={onCancel}>
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button size="xs" onClick={save}>
          {adding
            ? t('components.native-chat.annotations.add', 'Add annotation')
            : t('common.save', 'Save')}
        </Button>
      </div>
    </div>
  )
}
