import { defineFixture } from '../../../component-fixtures/component-fixture'
import { AgentStateDot, type AgentDotState } from './AgentStateDot'
import { agentStateLabel } from '@/lib/agent-status/presentation/agent-state-label'

const ALL_STATES: AgentDotState[] = [
  'working',
  'monitoring',
  'blocked',
  'waiting',
  'permission',
  'interrupted',
  'failed',
  'done',
  'idle',
  'unverifiable',
  'unconfirmed'
]

function StateGrid({
  size,
  progress
}: {
  size: 'sm' | 'md'
  progress?: number
}): React.JSX.Element {
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
      {ALL_STATES.map((state) => (
        <li key={state} className="flex items-center gap-2">
          <AgentStateDot state={state} size={size} progress={progress} title={null} />
          <span className="text-muted-foreground">{agentStateLabel(state)}</span>
        </li>
      ))}
    </ul>
  )
}

export const allStates = defineFixture({ width: 420, render: () => <StateGrid size="sm" /> })

export const allStatesMedium = defineFixture({ width: 420, render: () => <StateGrid size="md" /> })

export const withProgress = defineFixture({
  width: 420,
  render: () => <StateGrid size="md" progress={42} />
})

// Unread turns `done` into the blue circled check; other states stay unchanged.
export const unread = defineFixture({
  width: 420,
  render: () => (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
      {(['done', 'working', 'waiting', 'failed'] as const).map((state) => (
        <li key={state} className="flex items-center gap-2">
          <AgentStateDot state={state} size="sm" unread title={null} />
          <span className="text-muted-foreground">{agentStateLabel(state)} · unread</span>
        </li>
      ))}
    </ul>
  )
})

// A turn stopped by a usage limit shares the failed glyph in orange.
export const limited = defineFixture({
  width: 420,
  render: () => (
    <div className="flex items-center gap-2 text-xs">
      <AgentStateDot state="failed" size="sm" limited title={null} />
      <span className="text-muted-foreground">Limited</span>
    </div>
  )
})
