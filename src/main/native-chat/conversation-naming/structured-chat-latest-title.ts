import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import { chatNamingFailure } from '../../../shared/text-generation/chat-naming-failure-copy'
import { clampConversationNameFirstPrompt } from '../../../shared/source-control/ai/generation/conversation-name-generation'
import { hasStructuredChatPromptText } from '../../../shared/agent-session/requests/structured-agent-session-first-prompt'
import type { StructuredChatNamingDeps } from './structured-chat-naming-types'
import type { NamingRunFailure } from './structured-chat-naming-failures'

/**
 * "Regenerate title": names a chat from its latest turns with the chat-naming model and saves the
 * result as the chat's own name, replacing whatever it is called now (a user rename included),
 * because the person asked for it. Auto-naming never overwrites a name saved this way.
 */
export function createStructuredChatLatestTitle(
  deps: Pick<
    StructuredChatNamingDeps,
    'getStore' | 'readRecentTurns' | 'readJournalFirstPrompt' | 'generate'
  >,
  hooks: {
    refresh: (workspaceId: string, sessionId: string) => void
    warn: (sessionId: string, error: unknown) => void
    fail: (record: AgentSessionRecord, forName: string, failure: NamingRunFailure) => void
    applied: (sessionId: string) => void
  }
) {
  const active = new Set<string>()
  const exists = (sessionId: string) => !!deps.getStore()?.getRecord(sessionId)

  async function readTurns(sessionId: string): Promise<string> {
    const turns = (await deps.readRecentTurns?.(sessionId)) ?? ''
    if (hasStructuredChatPromptText(turns)) {
      return turns
    }
    // A chat whose outline is still empty is named from its first prompt instead.
    return clampConversationNameFirstPrompt(await deps.readJournalFirstPrompt(sessionId))
  }

  async function run(record: AgentSessionRecord): Promise<void> {
    const { sessionId } = record
    const turns = await readTurns(sessionId)
    if (!hasStructuredChatPromptText(turns)) {
      return
    }
    const result = await deps.generate(record, turns, () => exists(sessionId), true)
    const store = deps.getStore()
    if (!store?.getRecord(sessionId)) {
      return
    }
    if (!result) {
      // The person asked for a title: say why none came (e.g. agy naming is off) instead of nothing.
      hooks.fail(
        record,
        store.getRecord(sessionId)?.conversationName ?? '',
        chatNamingFailure('noAgentAvailable')
      )
      return
    }
    if ('name' in result && result.name) {
      const { applied } = await store.setUserConversationName(sessionId, result.name, 'rename')
      if (applied) {
        hooks.applied(sessionId)
      }
      return
    }
    hooks.fail(
      record,
      store.getRecord(sessionId)?.conversationName ?? '',
      'error' in result ? result : chatNamingFailure('noName')
    )
  }

  return {
    active: active as ReadonlySet<string>,
    /** Starts (or joins) a retitle; false if the host has no such chat. */
    regenerate: (sessionId: string): boolean => {
      const record = deps.getStore()?.getRecord(sessionId)
      if (!record) {
        return false
      }
      if (active.has(sessionId)) {
        return true
      }
      const { workspaceId } = record.location
      active.add(sessionId)
      hooks.refresh(workspaceId, sessionId)
      void run(record)
        .catch((error: unknown) => hooks.warn(sessionId, error))
        .finally(() => {
          active.delete(sessionId)
          hooks.refresh(workspaceId, sessionId)
        })
      return true
    }
  }
}
