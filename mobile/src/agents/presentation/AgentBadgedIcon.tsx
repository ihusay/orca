import { Activity } from 'lucide-react-native'
import { View } from 'react-native'
import type { ReactNode } from 'react'
import type { AgentMarkBadge } from '#shared/agent-status/presentation/agent-mark-badge'
import { radii, type MobilePalette } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

const BADGE_SIZE = 7

export function badgeColor(
  colors: MobilePalette,
  badge: Exclude<AgentMarkBadge, 'monitoring' | null>
): string {
  switch (badge) {
    case 'needs':
      return colors.agentQuestion
    case 'failed':
      return colors.statusRed
    case 'unread':
      return colors.unreadDot
    case 'working':
      return colors.agentWorkingDot
  }
}

/** An agent's mark with its most urgent state on the corner, as the desktop's folded card draws it. */
export function AgentBadgedIcon({
  badge,
  limited = false,
  ground,
  children
}: {
  badge: AgentMarkBadge
  /** Its failure only waits for usage to reset, as the session's own glyph shows. */
  limited?: boolean
  /** The surface behind it, which rings the badge apart from the mark. */
  ground: string
  children: ReactNode
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  return (
    <View>
      {children}
      {badge === 'monitoring' ? (
        <View style={[styles.badge, styles.monitoring, { backgroundColor: ground }]}>
          <Activity size={10} strokeWidth={3} color={colors.agentMonitoring} />
        </View>
      ) : badge ? (
        <View
          style={[
            styles.badge,
            styles.dot,
            {
              backgroundColor:
                badge === 'failed' && limited ? colors.agentQuestion : badgeColor(colors, badge),
              borderColor: ground
            }
          ]}
        />
      ) : null}
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  badge: { position: 'absolute', borderRadius: radii.pill },
  dot: { right: -3, bottom: -3, width: BADGE_SIZE + 3, height: BADGE_SIZE + 3, borderWidth: 1.5 },
  monitoring: { right: -4, bottom: -4, padding: 1 }
}))
