import type { AgentSpinnerStatus } from './presentation/AgentSpinner'
import type { AgentDotState } from '../worktree/agent-lineage/agent-row-display'

// The Home rollup glyph is the list's size; this maps a per-agent state onto its palette.
const GLYPH_STATUS: Record<AgentDotState, AgentSpinnerStatus> = {
  working: 'working',
  monitoring: 'monitoring',
  blocked: 'blocked',
  waiting: 'waiting',
  permission: 'permission',
  failed: 'failed',
  done: 'done',
  interrupted: 'interrupted',
  unconfirmed: 'unconfirmed',
  idle: 'inactive',
  unverifiable: 'unverifiable'
}

/** An agent's glyph; a finish not read yet is told apart by the spinner's `finish`. */
export function agentStatusGlyph(dotState: AgentDotState): AgentSpinnerStatus {
  return GLYPH_STATUS[dotState]
}
