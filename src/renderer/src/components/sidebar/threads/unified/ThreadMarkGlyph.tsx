import { AlarmClock, CircleCheck } from 'lucide-react'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { agentStateLabel } from '@/lib/agent-status/presentation/agent-state-label'
import type { ThreadMark } from './thread-mark'

export function ThreadMarkGlyph({ mark }: { mark: ThreadMark }): React.JSX.Element {
  const t = useTranslate()
  // A read finish is no mark: its row draws a grey check beside the time.
  if (mark === 'unread' || mark === 'done') {
    return (
      <span aria-label={t('sidebar.cardSlot.unread', 'Unread result')} className="flex">
        <CircleCheck className="size-3.5 text-unread" aria-hidden="true" />
      </span>
    )
  }
  if (mark === 'woke') {
    return (
      <AlarmClock
        role="img"
        aria-label={t('threads.snooze.wokeFrom', 'Woke from snooze')}
        className="size-3.5 text-foreground"
      />
    )
  }
  if (mark === 'working') {
    return (
      <span
        aria-label={agentStateLabel('working', t)}
        className="flex size-3.5 items-center justify-center"
      >
        <AgentWorkingSpinner size={11} />
      </span>
    )
  }
  if (mark === 'limited') {
    return <AgentStateDot state="failed" limited size="lg" title={null} />
  }
  return <AgentStateDot state={mark} size="lg" title={null} />
}
