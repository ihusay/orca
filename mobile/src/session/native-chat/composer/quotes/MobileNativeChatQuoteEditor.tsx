import { useLayoutEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text } from 'react-native'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'
import { MobileNativeChatQuoteComment } from './MobileNativeChatQuoteComment'
import type { MobileNativeChatQuotes } from './mobile-native-chat-quotes'
import { BottomDrawer } from '../../../../components/bottom-drawer/BottomDrawer'
import { SheetHeader } from '../../../../components/nav-bar/SheetHeader'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { pressedStyle, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'

/** A quote's passage and its optional comment, for a drawer that is already open. */
export function MobileNativeChatQuoteEditorContent({
  item,
  adding,
  onSave,
  onRemove,
  onCancel,
  isOpen,
  onHoldChange
}: {
  item: ResponseQuote
  adding: boolean
  onSave: (item: ResponseQuote) => void
  /** Absent where the quote is removed elsewhere. */
  onRemove?: () => void
  onCancel: () => void
  /** False from when it closes: it stays drawn while the drawer slides away. */
  isOpen: () => boolean
  /** The comment is being spoken with the finger down, so the drawer must not follow it. */
  onHoldChange: (held: boolean) => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const styles = useThemedStyles(quoteStylesSheet)
  const [comment, setComment] = useState(item.comment)
  const left = useRef(false)
  const stillOpen = () => !left.current && isOpen()
  /** The first way out wins: words still landing must not save what was cancelled or removed. */
  const leave = (by: () => void) => {
    if (stillOpen()) {
      left.current = true
      by()
    }
  }
  const save = () => leave(() => onSave({ ...item, comment }))
  return (
    <>
      <SheetHeader
        title={
          adding
            ? t('chat.selectionQuote.add', 'Add quote')
            : t('chat.selectionQuote.edit', 'Edit quote')
        }
        leading={{ label: t('common.cancel', 'Cancel'), onPress: () => leave(onCancel) }}
        trailing={{
          label: t('common.save', 'Save'),
          onPress: save
        }}
      />
      <ScrollView style={styles.passage}>
        <Text style={styles.quote}>{item.text}</Text>
      </ScrollView>
      <MobileNativeChatQuoteComment
        quoteId={item.id}
        value={comment}
        onChange={setComment}
        onSave={save}
        isOpen={stillOpen}
        onHoldChange={onHoldChange}
      />
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => leave(onRemove)}
          style={({ pressed }) => [styles.remove, pressed && pressedStyle]}
        >
          <Text style={styles.removeLabel}>{t('chat.selectionQuote.remove', 'Remove quote')}</Text>
        </Pressable>
      ) : null}
    </>
  )
}

/** Opens over the reply for a passage just selected in it, or for a waiting quote tapped there. */
export function MobileNativeChatQuoteEditor({
  item,
  quotes,
  onClose,
  onAfterClose
}: {
  item: ResponseQuote | null
  quotes: MobileNativeChatQuotes
  onClose: () => void
  onAfterClose?: () => void
}): React.JSX.Element {
  // The passage stays as it opened while the drawer slides away.
  const open = (next: ResponseQuote) => ({
    item: next,
    adding: !quotes.items.some(({ id }) => id === next.id)
  })
  const [held, setHeld] = useState(false)
  const openItem = useRef(item)
  useLayoutEffect(() => {
    openItem.current = item
  })
  const [shown, setShown] = useState(() => (item ? open(item) : null))
  // Opened again while it slides away, it starts over.
  const [opening, setOpening] = useState({ item, count: 0 })
  if (item !== opening.item) {
    setOpening({ item, count: opening.count + (item ? 1 : 0) })
    if (item) {
      setShown(open(item))
    }
  }
  return (
    <BottomDrawer
      visible={item !== null}
      onClose={onClose}
      onAfterClose={onAfterClose}
      dismissible={!held}
    >
      {shown ? (
        <MobileNativeChatQuoteEditorContent
          key={`${shown.item.id}:${opening.count}`}
          item={shown.item}
          adding={shown.adding}
          onCancel={onClose}
          isOpen={() => openItem.current !== null}
          onHoldChange={setHeld}
          onSave={(saved) => {
            quotes.save(saved)
            onClose()
          }}
          onRemove={
            shown.adding
              ? undefined
              : () => {
                  quotes.remove(shown.item.id)
                  onClose()
                }
          }
        />
      ) : null}
    </BottomDrawer>
  )
}

export const quoteStylesSheet = themedStyleSheet((colors) => ({
  passage: { maxHeight: 160, flexGrow: 0, marginHorizontal: spacing.lg, marginTop: spacing.sm },
  quote: {
    ...type.footnote,
    color: colors.textSecondary,
    paddingLeft: spacing.md,
    borderLeftWidth: 2,
    borderLeftColor: colors.borderSubtle
  },
  remove: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  removeLabel: { ...type.body, color: colors.statusRed }
}))
