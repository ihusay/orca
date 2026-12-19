import {
  Activity,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleStop,
  MessageCircleQuestion
} from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'
import { agentStateLabel, type AgentDotState } from '../../worktree/agent-lineage/agent-row-display'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { AgentWorkingSpinner } from './AgentWorkingSpinner'

/** The dot's box, so rows can line text up past it. */
export const AGENT_STATE_DOT_SIZE = 10

export function AgentQuestionIcon({ size }: { size: number }) {
  const colors = useMobileColors()
  return (
    <MessageCircleQuestion
      size={size}
      color={colors.agentQuestion}
      accessible={false}
      aria-hidden
    />
  )
}

/** How every list draws a settled agent: a blue circled check for a finish not read yet, grey once read,
 *  nothing while idle. */
export function SettledAgentGlyph({
  state,
  size,
  unread = false,
  limited = false
}: {
  state: 'done' | 'interrupted' | 'failed' | 'unconfirmed' | 'unverifiable' | 'idle'
  size: number
  unread?: boolean
  /** A failure at the account's usage limit: orange, since waiting mends it. */
  limited?: boolean
}) {
  const colors = useMobileColors()
  const shape = { size, accessible: false, 'aria-hidden': true }
  switch (state) {
    case 'done':
      return unread ? (
        <CircleCheck {...shape} color={colors.unreadDot} />
      ) : (
        <Check {...shape} color={colors.textMuted} />
      )
    case 'interrupted':
      return <CircleStop {...shape} color={colors.textMuted} />
    case 'failed':
      return <CircleAlert {...shape} color={limited ? colors.agentQuestion : colors.statusRed} />
    case 'unconfirmed':
    case 'unverifiable':
      return <CircleDashed {...shape} color={colors.agentWaiting} />
    case 'idle':
      return null
  }
}

/** `unverifiable` is a child row's lost contact: desktop's dashed amber ring, a missing-evidence
 *  mark rather than a state claim. */
export function AgentStateDot({
  state,
  unread = false,
  limited = false,
  size = AGENT_STATE_DOT_SIZE,
  decorative = false
}: {
  state: AgentDotState
  /** A finish not read yet is blue; a read one is grey. */
  unread?: boolean
  limited?: boolean
  size?: number
  decorative?: boolean
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const wrapperStyle =
    size === AGENT_STATE_DOT_SIZE ? styles.wrapper : [styles.wrapper, { width: size, height: size }]
  const hidden = decorative
    ? {
        'aria-hidden': true,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const
      }
    : undefined

  if (state === 'working') {
    return (
      <View {...hidden} style={wrapperStyle}>
        <AgentWorkingSpinner size={size} />
      </View>
    )
  }

  if (state === 'monitoring') {
    return (
      <View
        {...hidden}
        accessible={!decorative}
        style={wrapperStyle}
        accessibilityLabel={
          decorative
            ? undefined
            : t('components.agentStateDot.monitoring', 'Monitoring background tasks')
        }
      >
        <Activity size={size} color={colors.agentMonitoring} />
      </View>
    )
  }

  if (state === 'blocked' || state === 'waiting' || state === 'permission') {
    return (
      <View
        {...hidden}
        accessible={!decorative}
        style={wrapperStyle}
        accessibilityLabel={decorative ? undefined : agentStateLabel(state, t)}
      >
        <AgentQuestionIcon size={size} />
      </View>
    )
  }

  return (
    <View
      {...hidden}
      style={wrapperStyle}
      accessibilityLabel={
        decorative || state !== 'unverifiable'
          ? undefined
          : t('components.agentStateDot.unverifiable', 'No recent update')
      }
    >
      <SettledAgentGlyph state={state} size={size} unread={unread} limited={limited} />
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    width: AGENT_STATE_DOT_SIZE,
    height: AGENT_STATE_DOT_SIZE,
    alignItems: 'center',
    justifyContent: 'center'
  }
})
