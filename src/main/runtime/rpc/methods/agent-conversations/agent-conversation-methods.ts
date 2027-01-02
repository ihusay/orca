import { defineMethod, InvalidArgumentError } from '../../core'
import { chatPaneKey, chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import {
  AgentDoneParams,
  AgentListParams,
  AgentReadParams,
  AgentSendParams,
  AgentShowParams,
  AgentWaitParams
} from '../../../../../shared/rpc-contract/agent-conversation-params'
import type {
  AgentListResult,
  AgentReadResult,
  AgentSendResult,
  AgentShowResult,
  AgentWaitResult
} from '../../../../../shared/agent-conversations/agent-conversation-contracts'
import {
  agentConversationPlaces,
  projectAgentConversationList
} from '../../../agent-conversations/agent-conversation-list'
import { resolveAgentConversation } from '../../../agent-conversations/agent-conversation-address'
import { readAgentConversation } from '../../../agent-conversations/agent-conversation-read'
import { sendToAgentConversation } from '../../../agent-conversations/agent-conversation-send'
import { waitForAgentSend } from '../../../agent-conversations/agent-conversation-wait'
import { agentsSeenBy } from '../../../../bots/team-share/bot-share-chats'
import { MEMBER_FILTERED } from '../../callers/rpc-method-callers'

// Listing reads every workspace's open agents, so no workspace page may hide one.
const AGENT_LIST_WORKTREE_LIMIT = 10_000

/** `orca agent list/show/read/send/wait`: agents by their Orca session ID. Of these only `send` writes: one
 *  message into a chat, kept under its request ID; the rest never send to, start or wake an agent.
 *  `orca agent done` names no agent: it marks the calling one done. */
export const AGENT_CONVERSATION_METHODS = [
  defineMethod({
    name: 'agent.list',
    permission: 'workspace',
    share: 'not-shared',
    // Agent ids, chat records and transcripts live on the host that runs the agent.
    callers: { phone: 'execution-host', teammate: MEMBER_FILTERED },
    params: AgentListParams,
    handler: async (params, context): Promise<AgentListResult> =>
      projectAgentConversationList(
        await context.runtime.parts.overview.getWorktreePs(
          AGENT_LIST_WORKTREE_LIMIT,
          true,
          false,
          params.worktreeId,
          {
            agentInventory: true,
            seesAgent: agentsSeenBy(context)
          }
        ),
        params
      )
  }),
  defineMethod({
    name: 'agent.show',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: AgentShowParams,
    handler: async (params, { runtime }): Promise<AgentShowResult> => {
      const resolved = await resolveAgentConversation(runtime.parts.host, params.id)
      return {
        orcaSessionId: resolved.orcaSessionId,
        kind: resolved.kind,
        places: await agentConversationPlaces(runtime, runtime.parts.sessions, resolved)
      }
    }
  }),
  defineMethod({
    name: 'agent.done',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: AgentDoneParams,
    handler: async (_params, ctx): Promise<{ whenTurnEnds: true }> => {
      const { orchestrationCaller, orchestrationCompatibilityEvidence: shell } = ctx
      if (shell?.host) {
        throw new InvalidArgumentError(
          'An agent in an SSH or WSL terminal cannot mark itself done. The person can mark it done in Threads.'
        )
      }
      // A chat's identity was verified on the way in, so a terminal may not name a chat's pane.
      const pane =
        orchestrationCaller && 'sessionId' in orchestrationCaller
          ? chatPaneKey(orchestrationCaller.sessionId)
          : shell?.paneKey && !chatPaneKeySessionId(shell.paneKey)
            ? shell.paneKey
            : undefined
      if (ctx.pairedDeviceId !== undefined || !pane) {
        throw new InvalidArgumentError(
          'Only an agent in Orca can mark itself done, on the computer it runs on.'
        )
      }
      if (!ctx.runtime.parts.threads.doneAfterTurn(pane)) {
        throw new InvalidArgumentError(
          "Found no thread of the person's to mark done here. Its session can be open in another terminal too. A worker reports worker_done instead, and a bot's chats close with `orca bot chats close`."
        )
      }
      return { whenTurnEnds: true }
    }
  }),
  defineMethod({
    name: 'agent.read',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: AgentReadParams,
    handler: async (params, ctx): Promise<AgentReadResult> =>
      readAgentConversation(
        ctx,
        await resolveAgentConversation(ctx.runtime.parts.host, params.id),
        params
      )
  }),
  defineMethod({
    name: 'agent.send',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: AgentSendParams,
    handler: async (params, ctx): Promise<AgentSendResult> => sendToAgentConversation(ctx, params)
  }),
  defineMethod({
    name: 'agent.wait',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: AgentWaitParams,
    handler: async (params, ctx): Promise<AgentWaitResult> => waitForAgentSend(ctx, params)
  })
]
