import { useState, type RefObject } from 'react'
import { Text, View, type TextInputInstance } from 'react-native'
import { spacing, typography } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { queuedMessageStylesSheet } from '../../input/queued-messages/mobile-native-chat-queued-message-styles'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'
import { useCopyChatText } from '../../transcript/message-actions/use-copy-chat-text'
import { MobileNativeChatQuoteEditor } from './MobileNativeChatQuoteEditor'
import { KEEP_SELECTION_PROPS } from './keep-selection-props'
import { MobileNativeChatSelectionActions } from './MobileNativeChatSelectionActions'
import { useHeldSelection } from './use-held-selection'
import type { MobileNativeChatQuotes } from './mobile-native-chat-quotes'
import {
  readMobileNativeChatTranscriptQuote,
  useMobileNativeChatSelectionQuote
} from './use-mobile-native-chat-selection-quote'
import {
  appendNativeChatQuote,
  formatNativeChatQuote
} from '../../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection'

/** Offers the agent-reply passage the user selected as a quote or to copy, on the composer's top edge like the goal strip. */
export function MobileNativeChatQuoteTab({
  value,
  onChangeText,
  fieldRef,
  quotes
}: {
  /** The composer's draft, which the quote goes after as desktop's Add to chat puts it. */
  value: string
  onChangeText: (text: string) => void
  fieldRef: RefObject<TextInputInstance | null>
  /** Where a quote waits with its comment; null puts it straight into the draft. */
  quotes: MobileNativeChatQuotes | null
}): React.JSX.Element | null {
  const queuedMessageStyles = useThemedStyles(queuedMessageStylesSheet)
  const styles = useThemedStyles(quoteTabStylesSheet)
  const copy = useCopyChatText()
  const quote = useMobileNativeChatSelectionQuote()
  const { held, pressIn, pressOut, take } = useHeldSelection(readMobileNativeChatTranscriptQuote)
  const [adding, setAdding] = useState<ResponseQuote | null>(null)
  // Outside the offer, which goes with the selection as soon as the comment field takes focus.
  const editor = quotes ? (
    <MobileNativeChatQuoteEditor item={adding} quotes={quotes} onClose={() => setAdding(null)} />
  ) : null
  const passage = quote?.text ?? held?.quote.text
  if (passage === undefined) {
    return editor
  }
  return (
    <>
      {editor}
      <View
        style={[queuedMessageStyles.box, queuedMessageStyles.composerTab, styles.line]}
        testID="selection-quote-tab"
        {...KEEP_SELECTION_PROPS}
      >
        <Text style={styles.text} numberOfLines={1} ellipsizeMode="tail">
          {passage.replace(/\s+/g, ' ')}
        </Text>
        <MobileNativeChatSelectionActions
          onPressIn={pressIn}
          onPressOut={pressOut}
          onCopy={() => copy(take()?.plain ?? quote?.plain ?? passage)}
          onQuote={() => {
            const taken = quotes ? take() : null
            if (taken) {
              setAdding(taken.quote)
              return
            }
            onChangeText(appendNativeChatQuote(value, formatNativeChatQuote(passage)))
            // In the tap itself: iOS opens the keyboard only for a focus the gesture made.
            fieldRef.current?.focus()
          }}
        />
      </View>
    </>
  )
}

/** Also the hidden-characters tab's, whose line wraps. */
export const quoteTabStylesSheet = themedStyleSheet((colors) => ({
  line: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs
  },
  text: {
    flex: 1,
    minWidth: 0,
    color: colors.textMuted,
    fontSize: typography.metaSize
  },
  pressed: {
    backgroundColor: colors.translucentFill
  }
}))
