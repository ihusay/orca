// Finds which Orca chat a doubao tool belongs to: conversation id -> ACP session id (doubao's own
// store, undocumented as of 2.40.2) -> the file Orca published for that session. Anything missing
// refuses, since the environment here may be another chat's.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV,
  SHARED_TOOL_PROCESS_SESSION_ID_PATTERN
} from '#shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  DOUBAO_CONVERSATION_ID_ENV,
  doubaoDataDir,
  doubaoOrcaSessionsDir
} from '#shared/doubao/doubao-session-files'
import { parseJsonOrNull } from '#shared/json/parse-json-or-null'
import { isRecord } from '#shared/validation/record'
import { RuntimeClientError } from './connection/types'

const SESSION_ID_RE = new RegExp(`^${SHARED_TOOL_PROCESS_SESSION_ID_PATTERN}$`)

export type DoubaoToolSession = { token: string; record: Record<string, unknown> }

/** null outside a doubao tool. */
export async function readDoubaoToolSession(
  env: NodeJS.ProcessEnv
): Promise<DoubaoToolSession | null> {
  const conversationId = env[DOUBAO_CONVERSATION_ID_ENV]?.trim()
  if (!conversationId) {
    return null
  }
  const sessionId = await acpSessionOf(env, conversationId)
  const record = sessionId
    ? await readJsonRecord(join(doubaoOrcaSessionsDir(env), `${sessionId}.json`))
    : null
  const token = record?.[ORCA_AGENT_SESSION_TOOL_TOKEN_ENV]
  if (!record || typeof token !== 'string' || !token.trim()) {
    throw new RuntimeClientError(
      'session_tool_caller_missing',
      "Orca could not tell which of its chats ran this doubao command (the chat isn't an open Orca chat, or doubao changed how it records chats), so it ran nothing."
    )
  }
  return { token: token.trim(), record }
}

async function acpSessionOf(
  env: NodeJS.ProcessEnv,
  conversationId: string
): Promise<string | null> {
  const logins = join(doubaoDataDir(env), 'doubao-cli-pc-login')
  const accounts = await readdir(logins).catch(() => [])
  const found = new Set<string>()
  for (const account of accounts) {
    const store = await readJsonRecord(join(logins, account, 'db_storage.json'))
    const values = store?.values
    const entry = isRecord(values) ? values[`acp:conversation:${conversationId}`] : undefined
    // The store keeps each value as JSON text.
    const sessionId = typeof entry === 'string' ? (parseJsonOrNull(entry) ?? entry) : null
    if (typeof sessionId === 'string' && SESSION_ID_RE.test(sessionId)) {
      found.add(sessionId)
    }
  }
  // Two sign-ins naming different sessions can't be told apart, and a guess could act as another chat.
  return found.size === 1 ? [...found][0] : null
}

async function readJsonRecord(path: string): Promise<Record<string, unknown> | null> {
  const parsed = parseJsonOrNull(await readFile(path, 'utf-8').catch(() => ''))
  return isRecord(parsed) ? parsed : null
}
