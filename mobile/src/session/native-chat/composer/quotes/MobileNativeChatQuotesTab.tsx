import { useLayoutEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { ChevronUp, Pencil, Quote, X } from 'lucide-react-native'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'
import { BottomDrawer } from '../../../../components/bottom-drawer/BottomDrawer'
import { paddedIconButton } from '../../../../components/code-presentation/MobileSourceCopyButton'
import { SheetHeader } from '../../../../components/nav-bar/SheetHeader'
import { useBackClaim } from '../../../../navigation/use-back-claim'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { pressedStyle, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { queuedMessageStylesSheet } from '../../input/queued-messages/mobile-native-chat-queued-message-styles'
import { MobileNativeChatQuoteEditorContent, quoteStylesSheet } from './MobileNativeChatQuoteEditor'
import { quoteTabStylesSheet } from './MobileNativeChatQuoteTab'
import type { MobileNativeChatQuotes } from './mobile-native-chat-quotes'

const noop = () => {}

/** How many quotes the next message carries; opens them to edit or remove. */
export function MobileNativeChatQuotesTab({
  quotes
}: {
  quotes: MobileNativeChatQuotes
}): React.JSX.Element {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const queuedMessageStyles = useThemedStyles(queuedMessageStylesSheet)
  const tabStyles = useThemedStyles(quoteTabStylesSheet)
  const quoteStyles = useThemedStyles(quoteStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ResponseQuote | null>(null)
  // Its own editor each time, even for a quote opened again while the last one fades.
  const [opening, setOpening] = useState(0)
  const editingNow = useRef(editing)
  useLayoutEffect(() => {
    editingNow.current = editing
  })
  const { items } = quotes
  const count = items.length
  if (count === 0 && open) {
    // Sent or all removed: the next quote starts with the list closed.
    setOpen(false)
    setEditing(null)
  }
  // Over the drawer's own claim, as Cancel: Back leaves the edit, not the list.
  useBackClaim(
    editing
      ? () => {
          setEditing(null)
          return true
        }
      : null
  )
  const label = useMobileNativeChatQuoteCount(count)
  const close = () => {
    setOpen(false)
    setEditing(null)
  }
  return (
    <>
      {count > 0 ? (
        <View
          style={[queuedMessageStyles.box, queuedMessageStyles.composerTab]}
          testID="message-quotes-tab"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [tabStyles.line, styles.tab, pressed && tabStyles.pressed]}
            onPress={() => setOpen(true)}
          >
            <Quote size={14} color={colors.textMuted} strokeWidth={2} />
            <Text style={tabStyles.text}>{label}</Text>
            <ChevronUp size={16} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}
      <BottomDrawer visible={open} onClose={close} dismissible={editing === null}>
        {editing ? (
          <MobileNativeChatQuoteEditorContent
            key={`${editing.id}:${opening}`}
            item={editing}
            adding={false}
            onCancel={() => setEditing(null)}
            isOpen={() => editingNow.current !== null}
            // An edit already holds the drawer in place.
            onHoldChange={noop}
            onSave={(item) => {
              quotes.save(item)
              setEditing(null)
            }}
          />
        ) : (
          <>
            <SheetHeader title={label} onClose={close} />
            <ScrollView style={styles.list}>
              {items.map((item, index) => {
                const number = t('chat.selectionQuote.number', 'Quote {{number}}', {
                  number: index + 1
                })
                return (
                  <View key={item.id} style={styles.item}>
                    <View style={styles.itemHeader}>
                      <Text style={styles.number}>{number}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${t('chat.selectionQuote.edit', 'Edit quote')}, ${number}`}
                        onPress={() => {
                          setEditing(item)
                          setOpening(opening + 1)
                        }}
                        style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
                      >
                        <Pencil size={16} color={colors.textSecondary} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${t('chat.selectionQuote.remove', 'Remove quote')}, ${number}`}
                        onPress={() => quotes.remove(item.id)}
                        style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
                      >
                        <X size={18} color={colors.textSecondary} />
                      </Pressable>
                    </View>
                    <Text style={quoteStyles.quote} numberOfLines={6}>
                      {item.text}
                    </Text>
                    {item.comment ? <Text style={styles.comment}>{item.comment}</Text> : null}
                  </View>
                )
              })}
            </ScrollView>
          </>
        )}
      </BottomDrawer>
    </>
  )
}

export function useMobileNativeChatQuoteCount(count: number): string {
  const t = useMobileTranslation()
  return count === 1
    ? t('chat.selectionQuote.single', '1 quote')
    : t('chat.selectionQuote.count', '{{count}} quotes', { count })
}

const stylesSheet = themedStyleSheet((colors) => ({
  tab: { paddingRight: spacing.md },
  list: { maxHeight: 480 },
  item: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.xs
  },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  number: { ...type.footnote, flex: 1, color: colors.textPrimary, fontWeight: '600' },
  comment: { ...type.body, color: colors.textPrimary }
}))
