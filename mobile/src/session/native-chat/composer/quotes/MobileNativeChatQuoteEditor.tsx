import { useState } from 'react'
import { Pressable, ScrollView, Text } from 'react-native'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'
import type { MobileNativeChatQuotes } from './mobile-native-chat-quotes'
import { BottomDrawer } from '../../../../components/bottom-drawer/BottomDrawer'
import { groupFieldStylesSheet } from '../../../../components/composer-input/composer-input-styles'
import { TextField } from '../../../../components/composer-input/TextField'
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
  onCancel
}: {
  item: ResponseQuote
  adding: boolean
  onSave: (item: ResponseQuote) => void
  /** Absent where the quote is removed elsewhere. */
  onRemove?: () => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const styles = useThemedStyles(quoteStylesSheet)
  const fieldStyles = useThemedStyles(groupFieldStylesSheet)
  const [comment, setComment] = useState(item.comment)
  const placeholder = t('chat.selectionQuote.placeholder', 'Add a comment (optional)')
  return (
    <>
      <SheetHeader
        title={
          adding
            ? t('chat.selectionQuote.add', 'Add quote')
            : t('chat.selectionQuote.edit', 'Edit quote')
        }
        leading={{ label: t('common.cancel', 'Cancel'), onPress: onCancel }}
        trailing={{
          label: t('common.save', 'Save'),
          onPress: () => onSave({ ...item, comment })
        }}
      />
      <ScrollView style={styles.passage}>
        <Text style={styles.quote}>{item.text}</Text>
      </ScrollView>
      <TextField
        value={comment}
        onChangeText={setComment}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        multiline
        numberOfLines={3}
        style={[fieldStyles.underHeader, styles.comment]}
      />
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRemove}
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
  const [shown, setShown] = useState(() => (item ? open(item) : null))
  if (item && item !== shown?.item) {
    setShown(open(item))
  }
  return (
    <BottomDrawer visible={item !== null} onClose={onClose} onAfterClose={onAfterClose}>
      {shown ? (
        <MobileNativeChatQuoteEditorContent
          key={shown.item.id}
          item={shown.item}
          adding={shown.adding}
          onCancel={onClose}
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
  comment: { paddingVertical: spacing.md },
  remove: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  removeLabel: { ...type.body, color: colors.statusRed }
}))
