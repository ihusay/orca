import { useState } from 'react'
import { Activity, Moon } from 'lucide-react-native'
import { View } from 'react-native'
import type { AgentWorkingMode } from '#shared/agent-status/contracts/agent-status-types'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { radii } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { ArrivalFade } from '../../components/motion/ArrivalFade'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import { ProgressRing } from './ProgressRing'
import { AgentQuestionIcon, SettledAgentGlyph } from './AgentStateDot'
import { AgentWorkingSpinner } from './AgentWorkingSpinner'

const STATUS_SLOT_SIZE = 12
const LARGE_QUESTION_SIZE = 18
const LARGE_GLYPH_SIZE = 14

export type AgentSpinnerStatus = WorktreeStatus | 'blocked' | 'waiting' | 'unverifiable'

const QUIET_STATUSES: ReadonlySet<AgentSpinnerStatus> = new Set(['active', 'done', 'inactive'])

type AgentSpinnerProps = {
  sleeping?: boolean
  status: AgentSpinnerStatus | null
  /** How a finish draws: a grey check once read, a blue circled one while unread, a green dot for a completed automation run. */
  finish?: 'unread' | 'success'
  /** A failure at the account's usage limit. */
  limited?: boolean
  workingMode?: AgentWorkingMode
  /** A working program's own percentage, 0 to 100: the ring fills to it instead of turning. */
  progress?: number
  paused?: boolean
  visibilityKey?: string
  /** For columns with room: larger glyphs, the "?" most of all. */
  largeQuestion?: boolean
}

/** `status` null is a state not known yet (rows from the phone's store): the slot keeps its width, empty. */
export function AgentSpinner(props: AgentSpinnerProps) {
  const styles = useThemedStyles(stylesSheet)
  const [startedEmpty] = useState(props.status === null)
  if (startedEmpty) {
    return <ArrivingAgentStatus {...props} />
  }
  return props.status === null ? (
    <View style={styles.wrapper} />
  ) : (
    <AgentStatusGlyph {...props} status={props.status} />
  )
}

// Mounted with the empty slot, so the motion preference is read before the dot arrives and fades in.
function ArrivingAgentStatus(props: AgentSpinnerProps) {
  const styles = useThemedStyles(stylesSheet)
  const reducedMotion = useReduceMotion()
  if (props.status === null) {
    return <View style={styles.wrapper} />
  }
  return (
    <ArrivalFade animate={reducedMotion === false}>
      <AgentStatusGlyph {...props} status={props.status} />
    </ArrivalFade>
  )
}

function AgentStatusGlyph({
  status,
  finish,
  limited,
  sleeping = false,
  workingMode,
  progress,
  paused,
  visibilityKey,
  largeQuestion
}: AgentSpinnerProps & { status: AgentSpinnerStatus }) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  if (status === 'blocked' || status === 'waiting' || status === 'permission') {
    return (
      <View
        accessible
        style={largeQuestion ? styles.largeQuestion : styles.wrapper}
        accessibilityLabel={agentStateLabel(status, t)}
      >
        <AgentQuestionIcon size={largeQuestion ? LARGE_QUESTION_SIZE : STATUS_SLOT_SIZE} />
      </View>
    )
  }

  const monitoring =
    status === 'monitoring' || (status === 'working' && workingMode === 'monitoring')

  if (monitoring) {
    return (
      <View
        accessible
        style={styles.wrapper}
        accessibilityLabel={t('components.agentSpinner.monitoring', 'Monitoring background tasks')}
      >
        <Activity size={STATUS_SLOT_SIZE} color={colors.agentMonitoring} />
      </View>
    )
  }

  if (status === 'working' && progress !== undefined) {
    return (
      <View style={styles.wrapper}>
        <ProgressRing size={STATUS_SLOT_SIZE} percent={progress} />
      </View>
    )
  }

  if (status === 'working') {
    return (
      <View style={styles.wrapper}>
        <AgentWorkingSpinner
          size={STATUS_SLOT_SIZE}
          paused={paused}
          visibilityKey={visibilityKey}
        />
      </View>
    )
  }

  if (sleeping && QUIET_STATUSES.has(status)) {
    return (
      <View
        accessible
        accessibilityRole="image"
        style={styles.wrapper}
        accessibilityLabel={t('components.agentSpinner.sleeping', 'Sleeping')}
      >
        <Moon size={STATUS_SLOT_SIZE} color={colors.textMuted} accessible={false} aria-hidden />
      </View>
    )
  }

  if (status === 'done' && finish === 'success') {
    return (
      <View style={styles.wrapper}>
        <View style={styles.dot} />
      </View>
    )
  }

  // A quiet open workspace says nothing until it has a result to read.
  const settled =
    status === 'active'
      ? finish === 'unread'
        ? 'done'
        : 'idle'
      : status === 'inactive'
        ? 'idle'
        : status
  return (
    <View
      style={styles.wrapper}
      accessibilityLabel={
        settled === 'unconfirmed' || settled === 'unverifiable'
          ? agentStateLabel(settled, t)
          : undefined
      }
    >
      <SettledAgentGlyph
        state={settled}
        size={largeQuestion ? LARGE_GLYPH_SIZE : STATUS_SLOT_SIZE}
        unread={finish === 'unread'}
        limited={limited}
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  // Match desktop 12px shell/8px glyph so row baseline remains stable through status transitions.
  wrapper: {
    width: STATUS_SLOT_SIZE,
    height: STATUS_SLOT_SIZE,
    alignItems: 'center',
    justifyContent: 'center'
  },
  largeQuestion: { width: LARGE_QUESTION_SIZE, height: LARGE_QUESTION_SIZE },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.statusGreen
  }
}))
