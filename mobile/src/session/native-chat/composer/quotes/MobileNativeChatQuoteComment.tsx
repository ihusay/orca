import { useLayoutEffect, useRef } from 'react'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { MobileNativeChatSpokenField } from '../field/MobileNativeChatSpokenField'

/** A quote's comment: letting go of a hold saves it. */
export function MobileNativeChatQuoteComment({
  quoteId,
  value,
  onChange,
  onSave,
  isOpen,
  onHoldChange
}: {
  quoteId: string
  value: string
  onChange: (comment: string) => void
  onSave: () => void
  /** False once the sheet is on its way out, which may take the comment with it. */
  isOpen: () => boolean
  onHoldChange: (held: boolean) => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return (
    <MobileNativeChatSpokenField
      scope={`quote:${quoteId}`}
      value={value}
      onChange={onChange}
      insert={(edit) => {
        if (!mounted.current || !isOpen()) {
          return false
        }
        onChange(edit(value))
        return true
      }}
      onSubmit={onSave}
      label={t('chat.selectionQuote.placeholder', 'Add a comment (optional)')}
      holdLabel={t('chat.selectionQuote.holdPlaceholder', 'Comment, or hold to talk')}
      holdHint={t('chat.selectionQuote.releaseToSave', 'Release to save, slide up to cancel')}
      onHoldChange={onHoldChange}
      testID="quote-comment"
    />
  )
}
