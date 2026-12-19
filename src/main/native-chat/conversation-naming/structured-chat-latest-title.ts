import type { AgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-record'
import { chatNamingFailure } from '#shared/text-generation/chat-naming-failure-copy'
import { clampConversationNameFirstPrompt } from '#shared/source-control/ai/generation/conversation-name-generation'
import { hasStructuredChatPromptText } from '#shared/agent-session/requests/structured-agent-session-first-prompt'
import { errorMessage } from '#shared/errors/error-message'
import type { StructuredChatNamingDeps } from './structured-chat-naming-types'
import type { StructuredChatLatestTitleOutcome } from '../agent-session-wire/host/structured-agent-session-conversation-naming-types'

const STALE_ERROR =
  'The chat was renamed or cleared while its title was generated, so the new title was not saved.'
const BOT_HOME_ERROR = "A bot's Home chat keeps its name."
const NO_TURNS_ERROR = 'This chat has no messages to name it from yet.'

/** What the chat looked like when the person asked; the result lands only if it still does. */
type LatestTitleRun = {
  contextId: string | null
  expectedName: string | null
  expectedNameSource: 'user' | null
  /** Moves with each name the user gives, so a rename made and undone meanwhile still counts. */
  userNameVersion: number | undefined
  outcome: Promise<StructuredChatLatestTitleOutcome>
}

const contextIdOf = (record: AgentSessionRecord) =>
  record.providerContextBoundary?.operationId ?? null

/**
 * "Regenerate title": names a chat from its latest turns with the chat-naming model and saves the
 * result as the chat's own name, replacing whatever it is called now (a user rename included),
 * because the person asked for it. A rename or `/clear` made meanwhile wins over the result.
 */
export function createStructuredChatLatestTitle(
  deps: Pick<
    StructuredChatNamingDeps,
    'getStore' | 'readRecentTurns' | 'readJournalFirstPrompt' | 'generate' | 'isBotHomeChat'
  >,
  hooks: {
    refresh: (workspaceId: string, sessionId: string) => void
    warn: (sessionId: string, error: unknown) => void
    applied: (sessionId: string) => void
  }
) {
  const runs = new Map<string, LatestTitleRun>()

  const stillCurrent = (sessionId: string, run: Omit<LatestTitleRun, 'outcome'>): boolean => {
    const store = deps.getStore()
    const record = store?.getRecord(sessionId)
    return (
      !!record &&
      store?.userNameVersion?.(sessionId) === run.userNameVersion &&
      contextIdOf(record) === run.contextId &&
      (record.conversationName ?? null) === run.expectedName &&
      (record.conversationNameSource === 'user' ? 'user' : null) === run.expectedNameSource
    )
  }

  async function readTurns(sessionId: string): Promise<string> {
    const turns = (await deps.readRecentTurns?.(sessionId)) ?? ''
    if (hasStructuredChatPromptText(turns)) {
      return turns
    }
    // A chat whose outline is still empty is named from its first prompt instead.
    return clampConversationNameFirstPrompt(await deps.readJournalFirstPrompt(sessionId))
  }

  async function run(
    record: AgentSessionRecord,
    expected: Omit<LatestTitleRun, 'outcome'>
  ): Promise<StructuredChatLatestTitleOutcome> {
    const { sessionId } = record
    const current = () => stillCurrent(sessionId, expected)
    try {
      const turns = await readTurns(sessionId)
      if (!hasStructuredChatPromptText(turns)) {
        return { error: NO_TURNS_ERROR }
      }
      const result = await deps.generate(record, turns, current, true)
      if (!current()) {
        return { error: STALE_ERROR }
      }
      if (!result) {
        return { error: chatNamingFailure('noAgentAvailable').error }
      }
      if (!('name' in result) || !result.name) {
        return { error: 'error' in result ? result.error : chatNamingFailure('noName').error }
      }
      const store = deps.getStore()
      if (!store) {
        return { error: STALE_ERROR }
      }
      // Checked again as it saves: a rename or `/clear` already queued ahead of it wins.
      const { record: named, applied } = await store.setUserConversationName(
        sessionId,
        result.name,
        'rename',
        {
          expectedName: expected.expectedName,
          expectedNameSource: expected.expectedNameSource,
          contextId: expected.contextId,
          userNameVersion: expected.userNameVersion
        }
      )
      if (!applied) {
        return { error: STALE_ERROR }
      }
      hooks.applied(sessionId)
      return { name: named.conversationName ?? result.name }
    } catch (error) {
      hooks.warn(sessionId, error)
      return { error: errorMessage(error) }
    }
  }

  return {
    /** Chats whose retitle is running and would still land; a rename or `/clear` drops one. */
    active: (): string[] =>
      [...runs].filter(([sessionId, entry]) => stillCurrent(sessionId, entry)).map(([id]) => id),
    isActive: (sessionId: string): boolean => {
      const entry = runs.get(sessionId)
      return !!entry && stillCurrent(sessionId, entry)
    },
    /** Starts a retitle, or joins the one already running for the chat as it is now. */
    regenerate: (sessionId: string): Promise<StructuredChatLatestTitleOutcome> | null => {
      const store = deps.getStore()
      const record = store?.getRecord(sessionId)
      if (!record) {
        return null
      }
      if (deps.isBotHomeChat?.(record) === true) {
        return Promise.resolve({ error: BOT_HOME_ERROR })
      }
      const existing = runs.get(sessionId)
      if (existing && stillCurrent(sessionId, existing)) {
        return existing.outcome
      }
      const expected = {
        contextId: contextIdOf(record),
        expectedName: record.conversationName ?? null,
        expectedNameSource: record.conversationNameSource === 'user' ? ('user' as const) : null,
        userNameVersion: store?.userNameVersion?.(sessionId)
      }
      const { workspaceId } = record.location
      const entry: LatestTitleRun = {
        ...expected,
        outcome: run(record, expected).finally(() => {
          if (runs.get(sessionId) === entry) {
            runs.delete(sessionId)
          }
          hooks.refresh(workspaceId, sessionId)
        })
      }
      runs.set(sessionId, entry)
      hooks.refresh(workspaceId, sessionId)
      return entry.outcome
    }
  }
}
