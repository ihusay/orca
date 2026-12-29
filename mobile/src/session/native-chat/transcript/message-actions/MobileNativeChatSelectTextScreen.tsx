import { useCallback, useRef, useState, type RefObject } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type ViewStyle
} from 'react-native'
import { X } from 'lucide-react-native'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'
import { paddedIconButton } from '../../../../components/code-presentation/MobileSourceCopyButton'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useWindowSafeAreaInsets } from '../../../../layout/side-safe-area'
import { RouteModal } from '../../../../navigation/route-modal'
import { useBackClaim } from '../../../../navigation/use-back-claim'
import { pressedStyle, spacing, typography } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { MobileNativeChatQuoteEditor } from '../../composer/quotes/MobileNativeChatQuoteEditor'
import { MobileNativeChatSelectionActions } from '../../composer/quotes/MobileNativeChatSelectionActions'
import { useHeldSelection } from '../../composer/quotes/use-held-selection'
import { useMobileNativeChatQuoteCount } from '../../composer/quotes/MobileNativeChatQuotesTab'
import {
  useMobileNativeChatMessageQuotes,
  useMobileNativeChatQuotes
} from '../../composer/quotes/mobile-native-chat-quotes'
import { useMobileNativeChatQuoteHighlights } from '../../composer/quotes/use-mobile-native-chat-quote-highlights'
import { useMobileNativeChatSwipeSelect } from '../../composer/quotes/use-mobile-native-chat-swipe-select'
import { useCopyChatText } from './use-copy-chat-text'
import {
  readMobileNativeChatQuoteIn,
  useMobileNativeChatHasSelectionIn
} from '../../composer/quotes/use-mobile-native-chat-selection-quote'
import { useNativeChatProseText } from '../../preferences/native-chat-text-settings'
import {
  ignoreMarkdownLink,
  MarkdownLinkHandlerContext
} from '../../../../components/markdown/links/markdown-link-handler'
import { MobileNativeChatOpenFileContext } from '../../links/mobile-native-chat-open-file-context'
import { MobileNativeChatMarkdown } from '../message-content/MobileNativeChatMarkdown'

const declineImage = () => null
// The page turns selection off on its body, which would break a drag between blocks.
const SELECTABLE: ViewStyle & { userSelect: 'text' } = { userSelect: 'text' }

/** A message's text, free to select. A reply draws as in the chat, and its passages can be quoted
 *  one after another. */
export function MobileNativeChatSelectTextScreen({
  message,
  text,
  canQuote,
  onClose
}: {
  message: NativeChatMessage
  text: string
  canQuote: boolean
  onClose: () => void
}): React.JSX.Element {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const prose = useNativeChatProseText(1)
  const bodyRef = useRef<HostInstance>(null)
  const insets = useWindowSafeAreaInsets()
  const quotes = useMobileNativeChatQuotes()
  const [editing, setEditing] = useState<ResponseQuote | null>(null)
  const count = quotes?.items.length ?? 0
  const countLabel = useMobileNativeChatQuoteCount(count)
  useMobileNativeChatQuoteHighlights(
    bodyRef,
    useMobileNativeChatMessageQuotes(message.id),
    setEditing
  )
  useMobileNativeChatSwipeSelect(bodyRef, 'sideways')
  // In the web shell, system Back reaches the shell's claim stack, not this Modal: without a claim it closes the chat underneath.
  useBackClaim(() => {
    onClose()
    return true
  })
  return (
    <RouteModal visible animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.screen,
          {
            paddingTop: insets.top,
            paddingRight: insets.right,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left
          }
        ]}
      >
        <View style={styles.header}>
          <View style={styles.heading}>
            <Text style={styles.title} numberOfLines={1}>
              {t('chat.messageActionsSheet.selectText', 'Select text')}
            </Text>
            {/* The only sign a quote was kept where the page cannot mark it (iOS before 17.2). */}
            {canQuote && count > 0 ? (
              <Text style={styles.count} numberOfLines={1} accessibilityLiveRegion="polite">
                {countLabel}
              </Text>
            ) : null}
          </View>
          <View style={styles.headerActions}>
            <SelectedTextActions
              bodyRef={bodyRef}
              messageId={message.id}
              onQuote={canQuote && quotes ? setEditing : undefined}
            />
            <Pressable
              onPress={onClose}
              accessibilityLabel={t('common.close', 'Close')}
              accessibilityRole="button"
              style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
            >
              <X size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <View ref={bodyRef} style={SELECTABLE}>
            {/* Native text selects only within one Text, so there the whole message stays one. */}
            {message.role === 'assistant' && Platform.OS === 'web' ? (
              // Links stay still, so a tap or a drag never leaves the page; images read as their alt text,
              // as the image controls' own words must not enter a quote.
              <MarkdownLinkHandlerContext.Provider value={ignoreMarkdownLink}>
                <MobileNativeChatOpenFileContext.Provider value={undefined}>
                  <MobileNativeChatMarkdown
                    {...prose}
                    content={text}
                    tone="reply"
                    rangeSelectable
                    renderImage={declineImage}
                  />
                </MobileNativeChatOpenFileContext.Provider>
              </MarkdownLinkHandlerContext.Provider>
            ) : (
              <Text selectable style={styles.text}>
                {text}
              </Text>
            )}
          </View>
        </ScrollView>
      </View>
      {quotes ? (
        <MobileNativeChatQuoteEditor
          item={editing}
          quotes={quotes}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </RouteModal>
  )
}

/** Its own component, so a dragged selection handle redraws only these buttons. */
function SelectedTextActions({
  bodyRef,
  messageId,
  onQuote
}: {
  bodyRef: RefObject<HostInstance | null>
  messageId: string
  onQuote?: (quote: ResponseQuote | null) => void
}): React.JSX.Element | null {
  const copy = useCopyChatText()
  const { held, pressIn, pressOut, take } = useHeldSelection(
    useCallback(() => readMobileNativeChatQuoteIn(bodyRef.current, messageId), [bodyRef, messageId])
  )
  const selected = useMobileNativeChatHasSelectionIn(bodyRef)
  if (!selected && !held) {
    return null
  }
  return (
    <MobileNativeChatSelectionActions
      onPressIn={pressIn}
      onPressOut={pressOut}
      onCopy={() => {
        const passage = take()
        if (passage) {
          copy(passage.plain)
        }
      }}
      onQuote={onQuote && (() => onQuote(take()?.quote ?? null))}
    />
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  screen: { flex: 1, backgroundColor: colors.bgBase },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle
  },
  heading: { flexShrink: 1 },
  count: { color: colors.textSecondary, fontSize: typography.metaSize },
  title: {
    color: colors.textPrimary,
    fontSize: typography.titleSize,
    fontWeight: '600'
  },
  // As tall as Copy and Quote before they show, so they don't move the text under a swiping finger.
  headerActions: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  body: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  text: { color: colors.textPrimary, fontSize: typography.bodySize, lineHeight: 22 }
}))
