import {
  AGENT_SESSION_RESTART_CONTINUATION_MESSAGE,
  AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE
} from '../../agent-session/lifecycle/stopping/agent-session-restart-continuation'
import { isOrcaDispatchPrompt } from './agent-row-primary-text'

// One mail, several in one turn, and the notice that mail is waiting.
const MAIL_LEAD =
  /^\s*(?:\u2500{4} From: |\[Orca: \d+ messages, oldest first;|You have \d+ (?:new )?orchestration messages?\b)/

/** Mail and restart notes, which Orca writes into an agent's prompt. */
export function isOrcaNotePrompt(prompt: string): boolean {
  return (
    MAIL_LEAD.test(prompt) ||
    prompt.startsWith(AGENT_SESSION_RESTART_CONTINUATION_MESSAGE) ||
    prompt.startsWith(AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE)
  )
}

/** Those, or a task another agent dispatched: nothing a person typed. */
export function isPromptWrittenByOrca(prompt: string): boolean {
  return isOrcaNotePrompt(prompt) || isOrcaDispatchPrompt(prompt)
}
