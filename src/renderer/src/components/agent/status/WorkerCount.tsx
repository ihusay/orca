import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { WorkerCrew } from '#shared/agent-status/presentation/worker-crew'

/** How many of an agent's workers still run, out of all it has. */
export function WorkerCount({
  crew: { running, total, failed },
  className
}: {
  crew: WorkerCrew
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const label = [
    t('agents.workerCount.running', 'Workers: {{running}} of {{total}} running', {
      running,
      total
    }),
    failed ? t('agents.workerCount.failed', '{{failed}} failed', { failed }) : ''
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn('shrink-0 text-3xs tabular-nums', className)}
    >
      {running}/{total}
    </span>
  )
}
