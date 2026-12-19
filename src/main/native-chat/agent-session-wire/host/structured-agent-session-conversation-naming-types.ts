import type { AgentSessionNamingError } from '#shared/agent-session/agent-session-wire'
import type { SetAgentSessionUserName } from '../../../runtime/agent-session/records/agent-session-record-conversation-name'

/** Published only while the chat is still named forName. */
export type StructuredChatNamingFailure = AgentSessionNamingError & { forName: string }

/** What "Regenerate title" ended with: the saved name, or why there is none. */
export type StructuredChatLatestTitleOutcome = { name: string } | { error: string }

export type StructuredAgentSessionConversationNaming = {
  publishName: (workspaceId: string, sessionId: string) => void
  activeSessionIds: () => string[]
  failure: (sessionId: string) => StructuredChatNamingFailure | undefined
  /** Full failed naming output; local-only, never published. */
  failureOutput: (sessionId: string) => string | null
  /** Start or join naming; false if the host has no such chat. */
  regenerate: (sessionId: string) => boolean
  /** "Regenerate title": names the chat from its latest turns and saves that as the chat's own
   *  name; resolves with the outcome, or null if the host has no such chat. */
  regenerateLatestTitle?: (sessionId: string) => Promise<StructuredChatLatestTitleOutcome> | null
  /** Saves the user's name for the chat; null when the host has no such chat. `name` is what the
   *  chat is called afterwards, which differs from the request when a legacy alias was refused. */
  setUserName: SetAgentSessionUserName
  /** Applies an automatic provider title unless auto-naming is off, the chat is user-named or a person's bot
   *  Home (its /clear successors included), or a worker owns the name; a bot's other chats take it.
   *  An English-only title never replaces a mainly CJK name, unless it `mayBeUserRename`. */
  setProviderName: (
    sessionId: string,
    name: string,
    options?: { mayBeUserRename?: boolean }
  ) => Promise<boolean>
}
