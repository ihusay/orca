import { useContext, useState, type RefObject } from 'react'
import { Pressable, Text, View, type TextInputInstance } from 'react-native'
import { Copy, Ellipsis } from 'lucide-react-native'
import type { ResponseQuote } from '#shared/native-chat/input/quotes/response-quotes'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { pressedStyle, spacing, typography } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { queuedMessageStylesSheet } from '../../input/queued-messages/mobile-native-chat-queued-message-styles'
import {
  chatActionIcon,
  paddedIconButton
} from '../../../../components/code-presentation/MobileSourceCopyButton'
import { MobileNativeChatSelectionBarHostContext } from '../../lower-region/mobile-native-chat-lower-region-context'
import { ComposerPresentContext } from '../MobileNativeChatComposerSlot'
import { MobileNativeChatSelectionBarPlace } from './MobileNativeChatSelectionBarPlace'
import { MobileNativeChatReplySheetsContext } from '../../transcript/message-actions/MobileNativeChatReplySheets'
import { useCopyChatText } from '../../transcript/message-actions/use-copy-chat-text'
import { MobileNativeChatQuoteEditor } from './MobileNativeChatQuoteEditor'
import { KEEP_SELECTION_PROPS } from './keep-selection-props'
import { useHeldSelection } from './use-held-selection'
import type { MobileNativeChatQuotes } from './mobile-native-chat-quotes'
import {
  clearMobileNativeChatSelection,
  readMobileNativeChatTranscriptQuote,
  useMobileNativeChatSelectionQuote
} from './use-mobile-native-chat-selection-quote'
import {
  appendNativeChatQuote,
  formatNativeChatQuote
} from '../../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection'

/** What to do with the agent-reply passage the user selected: copy it, quote it, reply to it, or open its
 *  reply's actions. It floats over the transcript, or docks on the composer where nothing floats. */
export function MobileNativeChatQuoteTab({
  composer: ownComposer
}: {
  /** Absent in a read-only chat, which leaves nowhere to quote into. */
  composer?: {
    /** The draft, which the quote goes after as desktop's Add to chat puts it. */
    value: string
    onChangeText: (text: string) => void
    fieldRef: RefObject<TextInputInstance | null>
    /** Where a quote waits with its comment; null puts it straight into the draft. */
    quotes: MobileNativeChatQuotes | null
  }
}): React.JSX.Element | null {
  const colors = useMobileColors()
  const queuedMessageStyles = useThemedStyles(queuedMessageStylesSheet)
  const styles = useThemedStyles(quoteTabStylesSheet)
  const t = useMobileTranslation()
  const copy = useCopyChatText()
  const sheets = useContext(MobileNativeChatReplySheetsContext)
  const host = useContext(MobileNativeChatSelectionBarHostContext)
  const composer = useContext(ComposerPresentContext) ? ownComposer : undefined
  const quote = useMobileNativeChatSelectionQuote()
  const { held, pressIn, pressOut, take } = useHeldSelection(readMobileNativeChatTranscriptQuote)
  const [adding, setAdding] = useState<ResponseQuote | null>(null)
  // Outside the bar, which goes with the selection as soon as the comment field takes focus. A prompt or
  // an outage hides the composer but not this, or the comment being typed would go with it.
  const editor = ownComposer?.quotes ? (
    <MobileNativeChatQuoteEditor
      item={adding}
      quotes={ownComposer.quotes}
      onClose={() => setAdding(null)}
    />
  ) : null
  const passage = quote?.text ?? held?.quote.text
  if (passage === undefined) {
    return editor
  }
  const replyId = quote?.replyId ?? held?.quote.messageId ?? null
  const press = { onPressIn: pressIn, onPressOut: pressOut }
  const appendQuote = ({ value, onChangeText }: NonNullable<typeof composer>) => {
    const text = take()?.quote.text ?? passage
    onChangeText(appendNativeChatQuote(value, formatNativeChatQuote(text)))
    clearMobileNativeChatSelection()
  }
  const bar = (
    <View
      style={[
        queuedMessageStyles.box,
        host ? [queuedMessageStyles.closedBox, styles.floating] : queuedMessageStyles.composerTab
      ]}
      testID="selection-quote-tab"
      {...KEEP_SELECTION_PROPS}
    >
      <View style={[styles.line, styles.actions]}>
        <Text style={styles.text} numberOfLines={1} ellipsizeMode="tail">
          {passage.replace(/\s+/g, ' ')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.copy', 'Copy')}
          style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
          {...press}
          onPress={() => copy(take()?.plain ?? quote?.plain ?? passage)}
        >
          <Copy {...chatActionIcon} color={colors.textMuted} />
        </Pressable>
        {composer ? (
          <>
            <QuoteAction
              label={t('chat.selectionQuote.action', 'Quote')}
              hint={t(
                'chat.selectionQuote.hint',
                'Adds the selected text to your message as a quote'
              )}
              {...press}
              // The keyboard stays closed, so another passage can be quoted next.
              onPress={() => {
                const taken = composer.quotes ? take() : null
                if (taken) {
                  setAdding(taken.quote)
                } else {
                  appendQuote(composer)
                }
              }}
            />
            <QuoteAction
              label={t('chat.selectionQuote.reply', 'Reply')}
              hint={t(
                'chat.selectionQuote.replyHint',
                'Quotes the selected text in your message and opens the keyboard'
              )}
              {...press}
              onPress={() => {
                appendQuote(composer)
                // In the tap itself: iOS opens the keyboard only for a focus the gesture made.
                composer.fieldRef.current?.focus()
              }}
            />
          </>
        ) : null}
        {sheets && replyId !== null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('chat.message.moreActions', 'More actions')}
            style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
            {...press}
            onPress={() => {
              take()
              clearMobileNativeChatSelection()
              sheets.open(replyId)
            }}
          >
            <Ellipsis {...chatActionIcon} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  )
  return (
    <>
      {editor}
      <MobileNativeChatSelectionBarPlace host={host}>{bar}</MobileNativeChatSelectionBarPlace>
    </>
  )
}

function QuoteAction({
  label,
  hint,
  onPressIn,
  onPressOut,
  onPress
}: {
  label: string
  hint: string
  onPressIn: () => void
  onPressOut: () => void
  onPress: () => void
}): React.JSX.Element {
  const queuedMessageStyles = useThemedStyles(queuedMessageStylesSheet)
  const styles = useThemedStyles(quoteTabStylesSheet)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.action, pressed && pressedStyle]}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={onPress}
    >
      <View style={[queuedMessageStyles.steerPill, styles.shrinks]}>
        <Text style={queuedMessageStyles.steerLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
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
  actions: {
    paddingVertical: 0,
    gap: spacing.sm,
    paddingRight: spacing.md
  },
  action: {
    minHeight: 44,
    justifyContent: 'center',
    flexShrink: 1,
    minWidth: 0
  },
  // A long label on a narrow phone gives way before ⋯ does.
  shrinks: { flexShrink: 1, minWidth: 0 },
  floating: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: 0,
    paddingBottom: 0
  }
}))
