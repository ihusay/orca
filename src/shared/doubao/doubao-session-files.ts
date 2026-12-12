// doubao runs every chat's tools in one resident service, which keeps the environment of whoever
// started it. A tool tells its chat apart only by the conversation id the service sets per spawn.
import { homedir } from 'node:os'
import { join } from 'node:path'

export const DOUBAO_CONVERSATION_ID_ENV = 'MCP_VM_CONVERSATION_ID'

export function doubaoDataDir(env: Readonly<Record<string, string | undefined>>): string {
  return join(env.XDG_DATA_HOME?.trim() || join(homedir(), '.local', 'share'), 'doubao_cli')
}

/** Where Orca publishes each chat's tool environment, named by its ACP session id. */
export function doubaoOrcaSessionsDir(env: Readonly<Record<string, string | undefined>>): string {
  return join(doubaoDataDir(env), 'orca-sessions')
}
