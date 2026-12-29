import { useContext, useMemo, useRef, type ReactNode } from 'react'
import { View, type HostInstance } from 'react-native'
import { nativeChatProseToMarkdown } from '#shared/native-chat/transcript/row-content/native-chat-prose'
import { isTextBlock, type NativeChatBlock } from '#shared/native-chat/native-chat-types'
import {
  useMobileNativeChatPacedText,
  type MobileNativeChatPacedText
} from './use-mobile-native-chat-paced-text'
import { stylesSheet } from '../messages/mobile-native-chat-message-styles'
import { NATIVE_CHAT_QUOTE_SOURCE_DATASET } from '#shared/native-chat/input/quotes/native-chat-quote-selection'
import { useMobileNativeChatMessageQuotes } from '../../composer/quotes/mobile-native-chat-quotes'
import { useMobileNativeChatSwipeSelect } from '../../composer/quotes/use-mobile-native-chat-swipe-select'
import { MobileNativeChatReplySheetsContext } from '../message-actions/MobileNativeChatReplySheets'
import { MobileNativeChatRowOverlaysContext } from '../message-actions/mobile-native-chat-row-overlays'
import { useMobileNativeChatQuoteHighlights } from '../../composer/quotes/use-mobile-native-chat-quote-highlights'
import { useThemedStyles } from '../../../../theme/themed-styles'

// Keep frame-driven reveal renders inside this message’s prose subtree.
export function MobileNativeChatPacedProse({
  rowKey,
  blocks,
  growingBlock,
  paced,
  children
}: {
  rowKey: string
  blocks: NativeChatBlock[]
  growingBlock: NativeChatBlock | undefined
  paced: boolean
  children: (block: NativeChatBlock, index: number, shown: MobileNativeChatPacedText) => ReactNode
}): React.JSX.Element {
  const source = useMemo(() => nativeChatProseToMarkdown(blocks), [blocks])
  const shown = useMobileNativeChatPacedText(rowKey, source, growingBlock?.type === 'text', paced)
  let end = 0
  const rows = blocks.map((block, index) => {
    const text = isTextBlock(block) ? block.text : ''
    // Match the canonical join while preserving independently parsed blocks and attachment order.
    const start = end + (end > 0 && text.length > 0 ? 2 : 0)
    end = start + text.length
    const content = shown.text.slice(start, end)
    return children(block, index, {
      text: content,
      revealing: shown.revealing && (block === growingBlock || content.length < text.length)
    })
  })
  // A paced (agent) reply is one quote source, as desktop's message row is, so a selection may span its blocks.
  return paced && blocks.length > 0 ? (
    <QuoteSource messageId={rowKey}>{rows}</QuoteSource>
  ) : (
    <>{rows}</>
  )
}

/** Its own component, so a new quote redraws no prose. */
function QuoteSource({
  messageId,
  children
}: {
  messageId: string
  children: ReactNode
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  const ref = useRef<HostInstance>(null)
  const { openQuote } = useContext(MobileNativeChatRowOverlaysContext)
  useMobileNativeChatQuoteHighlights(ref, useMobileNativeChatMessageQuotes(messageId), openQuote)
  // Only where the chat draws the bar to copy or quote from, as for a long press.
  useMobileNativeChatSwipeSelect(
    ref,
    useContext(MobileNativeChatReplySheetsContext) ? 'rightward' : null
  )
  const dataSet = useMemo(
    () => ({
      ...NATIVE_CHAT_QUOTE_SOURCE_DATASET,
      nativeChatReplyId: messageId,
      nativeChatAnnotationSource: messageId
    }),
    [messageId]
  )
  const sourceProps = { dataSet }
  return (
    <View ref={ref} style={styles.lead} {...sourceProps}>
      {children}
    </View>
  )
}
