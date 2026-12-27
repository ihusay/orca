import { Ellipsis } from 'lucide-react-native'
import { useState } from 'react'
import { Platform, Pressable } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { radii } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

/** Opens a row's long-press menu for a keyboard or screen reader. The page can't offer accessibility
 *  actions as the app does, so this takes no room beside the row until it is focused. */
export function RowMoreButton({ subject, onPress }: { subject: string; onPress: () => void }) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const [focused, setFocused] = useState(false)
  if (Platform.OS !== 'web') {
    return null
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${subject}, ${t('chat.message.moreActions', 'More actions')}`}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={focused ? styles.focused : styles.hidden}
    >
      <Ellipsis size={18} color={colors.textPrimary} />
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  hidden: { position: 'absolute', right: 0, top: 0, width: 1, height: 1, overflow: 'hidden' },
  focused: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 44,
    height: 44,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.bgRaised
  }
}))
