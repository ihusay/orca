import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import {
  StateIndicatorTooltip,
  type StateIndicatorTooltipSide
} from '@/components/agent/status/StateIndicatorTooltip'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import type { WorktreeStatus } from '../../../../../../shared/worktree/row-display/worktree-status-rollup'

export type Status = WorktreeStatus

type StatusIndicatorProps = Omit<React.ComponentProps<'span'>, 'title'> & {
  status: Status
  /** A finish not read yet: a blue circled check instead of a grey one. */
  unread?: boolean
  /** Every failure here stopped at a usage limit. */
  limited?: boolean
  showTooltip?: boolean
  tooltipSide?: StateIndicatorTooltipSide
}

const AGENT_STATUS_TOOLTIP_STATUSES = new Set<Status>([
  'working',
  'monitoring',
  'permission',
  'failed',
  'interrupted',
  'unconfirmed',
  'done'
])

const StatusIndicator = React.memo(function StatusIndicator({
  status,
  unread = false,
  limited = false,
  className,
  showTooltip = true,
  tooltipSide,
  ...rest
}: StatusIndicatorProps) {
  const t = useTranslate()
  const tooltipLabel =
    !showTooltip || !AGENT_STATUS_TOOLTIP_STATUSES.has(status)
      ? null
      : limited && status === 'failed'
        ? t('threads.limited', 'Limited')
        : getWorktreeStatusLabel(status)
  // A quiet open workspace says nothing until it has a result to read.
  const state =
    status === 'active' ? (unread ? 'done' : null) : status === 'inactive' ? null : status
  const indicator = (
    <span
      className={cn('inline-flex h-3 w-3 shrink-0 items-center justify-center', className)}
      {...rest}
    >
      {state === 'working' ? (
        <AgentWorkingSpinner size={10} />
      ) : state ? (
        <AgentStateDot state={state} size="md" title={null} unread={unread} limited={limited} />
      ) : null}
    </span>
  )

  return (
    <StateIndicatorTooltip label={tooltipLabel} side={tooltipSide}>
      {indicator}
    </StateIndicatorTooltip>
  )
})

export default StatusIndicator
