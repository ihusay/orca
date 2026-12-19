import type { Bot } from '../../../../shared/bot-types'
import { botHomeOfSession } from '../../../../shared/bots/bot-home-of'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import { createChatOrcaSessionIdResolver } from '../../orchestration/addressing/session-lineage/canonical-orca-session-id'
import { normalizeSourceControlAiSettings } from '../../../../shared/source-control/ai/settings/source-control-ai-settings'
import { resolveSourceControlActionRecipe } from '../../../../shared/source-control/ai/source-control-ai-operation-policy'
import { normalizeSourceControlActionRecipe } from '../../../../shared/source-control/ai/recipes/source-control-ai-actions'
import {
  renderConversationNamePrompt,
  sanitizeGeneratedConversationName
} from '../../../../shared/source-control/ai/generation/conversation-name-generation'
import { chatNamingAgentTarget } from './structured-chat-naming-agent-launch'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { AgentLaunchProfileSettings } from '../../../../shared/agent-launch/choices/tui-agent-launch-defaults'
import { chatNamingFailure } from '../../../../shared/text-generation/chat-naming-failure-copy'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { CommitMessageAgentEnvironmentResolvers } from '../../../text-generation/execution/commit-message-agent-environment'
import {
  canChatAgentGenerateName,
  usesChatAgentForNaming
} from '../../../native-chat/conversation-naming/structured-chat-automatic-generation'
import type { StructuredChatNamingDeps } from '../../../native-chat/conversation-naming/structured-chat-naming-types'
import type { StructuredAgentSessionLogger } from '../../../native-chat/agent-session-wire/host/structured-agent-session-logger'
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { LOCAL_COMMIT_MESSAGE_HOST_KEY } from '../../../../shared/source-control/ai/generation/commit-message-host-key'
import type { resolveCommitMessageSettings as resolveTextGenerationParams } from '../../../text-generation/commit-message-text-generation'
import { resolveGenerationTarget } from '../../../agent-hooks/first-work/first-work-generation-target'
import type { AgentSessionConversationOutline } from '../../../../shared/agent-session/view/messages/agent-session-conversation-outline'

const RECENT_TURNS_FOR_TITLE = 8
/** Host naming agents "Regenerate title" tries, in order, when the chat's own agent can't name it. */
const REGENERATE_TITLE_FALLBACK_AGENTS = ['claude', 'codex'] as const

/** The newest turns of an outline as `User:` / `Assistant:` lines, oldest first. */
export function recentTurnsTranscript(outline: AgentSessionConversationOutline): string {
  return outline.entries
    .slice(-RECENT_TURNS_FOR_TITLE)
    .flatMap((entry) => [
      ...(entry.preview.trim() ? [`User: ${entry.preview.trim()}`] : []),
      ...(entry.reply?.trim() ? [`Assistant: ${entry.reply.trim()}`] : [])
    ])
    .join('\n\n')
}

type StructuredChatNamingRuntime = {
  resolveWorkspace: (
    workspaceId: string
  ) => Promise<{ path: string; executionHostId: ExecutionHostId }>
  resolveNamingEnvironment: (agent: string) => Promise<Record<string, string>>
  getAgentEnvResolvers: () => CommitMessageAgentEnvironmentResolvers | undefined
  workerTaskTitle: StructuredChatNamingDeps['workerTaskTitle']
  isWorkerChat?: StructuredChatNamingDeps['isWorkerChat']
  retitleOpenTab: StructuredChatNamingDeps['onNamed']
}

export function structuredChatNamingDeps(
  getStore: () => {
    getBots?: () => readonly Bot[]
    getSettings: () => Parameters<typeof resolveTextGenerationParams>[0] &
      AgentLaunchProfileSettings &
      ReturnType<StructuredChatNamingDeps['getSettings']> &
      Pick<GlobalSettings, 'antigravityChatNaming'>
  },
  runtime: StructuredChatNamingRuntime,
  logger: StructuredAgentSessionLogger
): StructuredChatNamingDeps {
  return {
    getStore: () => getStructuredAgentSessionHost()?.deps.store ?? null,
    getSettings: () => getStore().getSettings(),
    readFirstPrompt: async (sessionId, hostStartedAt) => {
      const host = getStructuredAgentSessionHost()
      return host ? host.namingPrompt(sessionId, hostStartedAt) : ''
    },
    readJournalFirstPrompt: async (sessionId) => {
      const host = getStructuredAgentSessionHost()
      return host ? host.namingPrompt(sessionId) : ''
    },
    readRecentTurns: async (sessionId) => {
      const host = getStructuredAgentSessionHost()
      return host ? recentTurnsTranscript(await host.conversationOutline(sessionId)) : ''
    },
    workerTaskTitle: runtime.workerTaskTitle,
    isWorkerChat: runtime.isWorkerChat,
    isBotHomeChat: (record) => {
      const bot = botOfHomeWorkspace(getStore().getBots?.() ?? [], record.location.workspaceId)
      return bot
        ? botHomeOfSession(bot, record.sessionId, createChatOrcaSessionIdResolver()) !== null
        : false
    },
    generate: async (record, firstPrompt, shouldExecute, recent) => {
      // Unsupported execution contexts keep the seed regardless of native naming settings.
      if (record.location.wslDistro !== null) {
        return null
      }
      const workspace = await runtime.resolveWorkspace(record.location.workspaceId)
      if (workspace.executionHostId !== LOCAL_EXECUTION_HOST_ID) {
        return null
      }
      const current = getStore().getSettings()
      const source = normalizeSourceControlAiSettings(
        current.sourceControlAi,
        current.commitMessageAi
      )
      const recipe = resolveSourceControlActionRecipe({
        settings: current,
        actionId: 'conversationName'
      })
      let useChatAgent = usesChatAgentForNaming(recipe)
      const log = { scope: 'conversation-name', sessionId: record.sessionId }
      // "Regenerate title" was asked for: when the chat's own agent can't name it (e.g. agy with
      // its naming off), a host naming agent names it instead of nothing happening.
      let fallbackAgents: readonly (typeof record.provider)[] = []
      if (useChatAgent && !canChatAgentGenerateName(record.provider, current)) {
        if (!recent) {
          return null
        }
        useChatAgent = false
        fallbackAgents = REGENERATE_TITLE_FALLBACK_AGENTS
      }
      // agy names a chat by sending Orca's prompt on the chat's sign-in, so only once opted in.
      const agyNamingAllowed = (): boolean =>
        getStore().getSettings().antigravityChatNaming === true
      if (useChatAgent && (record.provider === 'grok' || record.provider === 'antigravity')) {
        const generateText = getStructuredAgentSessionHost()?.deps.adapter.generateText
        try {
          if (!generateText) {
            throw new Error('Native naming is unavailable')
          }
          if (!recipe.commandInputTemplate?.trim()) {
            throw new Error('Chat name template is empty')
          }
          const output = await generateText({
            agent: record.provider,
            accountHome: record.accountHome,
            prompt: renderConversationNamePrompt({ firstPrompt, recent }, recipe),
            // Turning it off stops a run that hasn't sent its prompt yet.
            shouldExecute:
              record.provider === 'antigravity'
                ? () => agyNamingAllowed() && shouldExecute?.() !== false
                : shouldExecute
          })
          if (output === null) {
            return null
          }
          const name = sanitizeGeneratedConversationName(output)
          if (name) {
            return { name }
          }
          throw new Error('The naming agent returned an empty title')
        } catch (error) {
          logger.warn('Native chat naming failed', { ...log, error })
          return chatNamingFailure(record.provider === 'grok' ? 'grokFailed' : 'antigravityFailed')
        }
      }
      const {
        generateConversationNameFromContext,
        resolveCommitMessageSettings: resolveTextGenerationParams
      } = await import('../../../text-generation/commit-message-text-generation')
      const withNamingAgent = (agentId: typeof record.provider) => ({
        ...current,
        sourceControlAi: {
          ...source,
          actions: {
            ...source.actions,
            conversationName: normalizeSourceControlActionRecipe({ ...recipe, agentId })
          }
        }
      })
      const candidates = fallbackAgents.length
        ? fallbackAgents
        : [useChatAgent ? record.provider : null]
      let settings: ReturnType<typeof resolveTextGenerationParams> | null = null
      let target: Awaited<ReturnType<typeof resolveGenerationTarget>> = null
      for (const agentId of candidates) {
        settings = resolveTextGenerationParams(
          agentId ? withNamingAgent(agentId) : current,
          LOCAL_COMMIT_MESSAGE_HOST_KEY,
          'conversationName',
          null
        )
        if (!settings.ok) {
          logger.warn(settings.error, log)
          if (fallbackAgents.length) {
            continue
          }
          return { error: settings.error }
        }
        target = useChatAgent
          ? await chatNamingAgentTarget(
              record,
              workspace.path,
              runtime.resolveNamingEnvironment,
              current
            )
          : await resolveGenerationTarget(
              { worktreeId: record.location.workspaceId, cwd: workspace.path },
              settings.params.agentId,
              // WSL sessions returned above; a host session names on the host, with the host account.
              {
                getAgentEnvResolvers: runtime.getAgentEnvResolvers,
                getGenerationRuntime: () => ({ kind: 'host' })
              }
            )
        if (target) {
          break
        }
      }
      if (!settings?.ok) {
        return chatNamingFailure('noAgentAvailable')
      }
      if (!target) {
        const failure = chatNamingFailure('noAgentAvailable')
        logger.warn(failure.error, log)
        return failure
      }
      const result = await generateConversationNameFromContext(
        { firstPrompt, recent },
        settings.params,
        target,
        shouldExecute
      )
      if (result.success) {
        return { name: result.name }
      }
      logger.warn(result.error, log)
      return result.canceled
        ? null
        : { error: result.error, errorCode: result.errorCode, failureOutput: result.failureOutput }
    },
    onNamed: (workspaceId, sessionId) => {
      try {
        // Lists that show the chat without its tab, a closed one too, learn the name from the feed.
        getStructuredAgentSessionHost()?.publishConversationName(sessionId)
      } catch (error) {
        logger.warn('Chat name publication failed', {
          scope: 'conversation-name',
          sessionId,
          error
        })
      }
      runtime.retitleOpenTab(workspaceId, sessionId)
    },
    logger
  }
}
