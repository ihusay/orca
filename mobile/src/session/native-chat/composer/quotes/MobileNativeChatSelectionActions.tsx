import { Pressable, Text, View } from 'react-native'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { pressedStyle } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { queuedMessageStylesSheet } from '../../input/queued-messages/mobile-native-chat-queued-message-styles'
import { KEEP_SELECTION_PROPS } from './keep-selection-props'

/** Copy and Quote for the selected passage, alike in the chat and on the Select text screen. */
export function MobileNativeChatSelectionActions({
  onPressIn,
  onPressOut,
  onCopy,
  onQuote
}: {
  onPressIn: () => void
  onPressOut: () => void
  onCopy: () => void
  /** Absent where there is no message to quote into. */
  onQuote?: () => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const { steerPill, steerLabel } = useThemedStyles(queuedMessageStylesSheet)
  const action = (label: string, onPress: () => void, hint?: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && pressedStyle]}
    >
      <View style={steerPill}>
        <Text style={steerLabel}>{label}</Text>
      </View>
    </Pressable>
  )
  return (
    <View style={styles.actions} {...KEEP_SELECTION_PROPS}>
      {action(t('common.copy', 'Copy'), onCopy)}
      {onQuote
        ? action(
            t('chat.selectionQuote.action', 'Quote'),
            onQuote,
            t('chat.selectionQuote.hint', 'Adds the selected text to your message as a quote')
          )
        : null}
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  actions: { flexDirection: 'row', flexShrink: 0 },
  // A 44 pt target around the pill.
  action: { minHeight: 44, paddingHorizontal: 3, justifyContent: 'center' }
}))
