import type { TuiAgent } from './tui-agent'

/** Agents Orca runs only as a chat: no terminal launch, whatever the surface settings say. */
const CHAT_ONLY_AGENTS: ReadonlySet<string> = new Set<TuiAgent>(['doubao'])

export function isChatOnlyAgent(agent: string | null | undefined): boolean {
  return !!agent && CHAT_ONLY_AGENTS.has(agent)
}
