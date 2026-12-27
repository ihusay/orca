import { Text, View } from 'react-native'
import {
  AUTO_REPO_COLORS,
  DEFAULT_REPO_BADGE_COLOR,
  resolveRepoBadgeColor,
  softMarkColors
} from '#shared/repository/appearance/repo-badge-color'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColorScheme } from '../../theme/use-mobile-color-scheme'

export function resolveWorktreePillColor(repoColor: string | undefined, seed: string): string {
  const normalized = resolveRepoBadgeColor(repoColor)
  if (normalized !== DEFAULT_REPO_BADGE_COLOR) {
    return normalized
  }
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0
  }
  return AUTO_REPO_COLORS[(hash >>> 0) % AUTO_REPO_COLORS.length] ?? DEFAULT_REPO_BADGE_COLOR
}

export function WorktreePill({
  label,
  repoColor,
  seed,
  capped = true
}: {
  label: string
  repoColor?: string
  seed: string
  /** Cap width when a title follows on the same line; relax when the pill stands alone. */
  capped?: boolean
}) {
  const trimmed = label.trim()
  const scheme = useMobileColorScheme()
  const styles = useThemedStyles(stylesSheet)
  if (!trimmed) {
    return null
  }
  const soft = softMarkColors(resolveWorktreePillColor(repoColor, seed), scheme)
  return (
    <View
      style={[
        styles.pill,
        capped ? styles.pillCapped : styles.pillUnbounded,
        { backgroundColor: soft.background }
      ]}
    >
      <Text style={[styles.label, { color: soft.foreground }]} numberOfLines={1}>
        {trimmed}
      </Text>
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  pill: {
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
    justifyContent: 'center'
  },
  pillCapped: {
    flexShrink: 0,
    maxWidth: 92
  },
  pillUnbounded: {
    flexShrink: 1,
    minWidth: 0
  },
  label: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600'
  }
}))
