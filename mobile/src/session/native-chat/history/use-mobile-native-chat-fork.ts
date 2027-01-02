import { createContext, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AgentSessionOptionsResult } from '../../../../../src/shared/agent-session/options/protocol/agent-session-options-result'
import {
  AGENT_SESSION_CREATE_FORK_RUNTIME_CAPABILITY,
  AGENT_SESSION_CREATE_FORK_ORIGINAL_RUNTIME_CAPABILITY,
  AGENT_SESSION_CREATE_MESSAGE_RUNTIME_CAPABILITY
} from '../../../../../src/shared/agent-session/lifecycle/operations/agent-session-create-capabilities'
import { latestAgentSessionContextClearSequence } from '../../../../../src/shared/agent-session/conversation-context/agent-session-context-clear'
import {
  projectionBesideStreamedText,
  rowsBesideStreamedText
} from '../../../../../src/shared/agent-session/view/structured-agent-session-streamed-text-rows'
import { isTuiAgent } from '../../../../../src/shared/agent-launch/catalog/tui-agent-config'
import type { TuiAgent } from '../../../../../src/shared/agent-launch/catalog/tui-agent'
import type { NativeChatSideChatQuestion } from '#shared/native-chat/input/commands/native-chat-side-chat-command'
import { withQueuedSideChatContext } from '#shared/native-chat/input/queued-messages/queued-side-chat-context'
import type { MobileChatBranch } from '../../mobile-structured-chat-fork'
import type { StructuredAgentSessionHostCapabilityState } from '../../../../../src/shared/agent-session/capabilities/structured-agent-session-host-capability'
import {
  nativeChatForkInventory,
  nativeChatForkSupport,
  nativeChatRowOffersFork
} from '../../../../../src/shared/native-chat/transcript/turns/native-chat-fork-offer'
import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import { isRootAgentJournalItem } from '../../../../../src/shared/agent-session/journal/agent-session-journal-producer'
import {
  nativeChatTurnMembership,
  type NativeChatTurnJournal
} from '../../../../../src/shared/native-chat/transcript/turns/native-chat-turn-membership'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import { useMobileRegisteredAgent } from '../agent-session/use-mobile-registered-agent'

/** The fork a response offers: none, an empty held slot, drawn disabled, or pressable. */
export type MobileNativeChatForkOffer = 'hidden' | 'reserved' | 'disabled' | 'available'

/** What `/fork` did: opened a fork, waited on one already opening, or found no response to copy. */
export type MobileNativeChatForkLatestOutcome = 'started' | 'pending' | 'working' | 'none'

type CopyTextCallback = (text: string) => void

export type MobileNativeChatFork = {
  subscribe: (listener: () => void) => () => void
  offerFor: (message: NativeChatMessage) => MobileNativeChatForkOffer
  fork: (message: NativeChatMessage) => void
  newChatOffer: () => 'hidden' | 'disabled' | 'available'
  startNewChatWithMessage: (message: NativeChatMessage, onCopy?: CopyTextCallback) => void
  /** Whether `/fork` is Orca's here: the host and agent confirmed they can fork, as on desktop. */
  commandOffered: () => boolean
  /** The host hasn't said yet whether `/side` and `/btw` are Orca's here. */
  commandPending: () => boolean
  /** `/fork`: copies through the newest response that offers a fork, as desktop's command does. */
  forkLatest: () => MobileNativeChatForkLatestOutcome
  sideChatOffer: () => MobileNativeChatSideChatOffer
  /** Why a side chat can't copy this chat now; null when it can. */
  sideChatRefusal: () => Exclude<MobileNativeChatForkLatestOutcome, 'started'> | null
  /** Opens a side chat that asks `question`, or keeps `draft` in its message box unsent. */
  openSideChat: (carry: { question: string } | { draft: string }) => Promise<boolean>
  sendToSideChat: (
    question: NativeChatSideChatQuestion,
    take: (onUnconfirmed: () => void) => Promise<boolean>
  ) => Promise<boolean>
}

/** Hidden where this chat or host can't open one; otherwise why it can't now, or available. */
export type MobileNativeChatSideChatOffer = 'hidden' | 'pending' | 'available'

/** Fixed by the row's own kind, never by support or turn state, so the meta row never shifts. */
export function mobileNativeChatRowHoldsForkSlot(message: NativeChatMessage): boolean {
  return (
    message.role === 'assistant' &&
    message.source === 'transcript' &&
    !message.agentStart &&
    isRootAgentJournalItem(message)
  )
}

export const MobileNativeChatForkContext = createContext<MobileNativeChatFork | null>(null)

export function useMobileNativeChatFork(input: {
  client: RpcClient | null
  hostCapabilities: readonly string[] | undefined
  hostStatusPending: boolean
  agent: string | null
  sessionId: string | null
  messages: readonly NativeChatMessage[]
  turnJournal: NativeChatTurnJournal | null
  agentWorking: boolean
  /** The chat's options read on its installed agent; the host's own discovery owns it. */
  sessionForkSupport: AgentSessionOptionsResult['forkSupport']
  createFork: (agent: TuiAgent, branch: MobileChatBranch, draft?: string) => Promise<boolean>
  captureComposer: () => (question: NativeChatSideChatQuestion) => void
  createNewChat: (
    agent: TuiAgent,
    message: NativeChatMessage,
    onCopy?: CopyTextCallback
  ) => Promise<void>
}): MobileNativeChatFork {
  const host: StructuredAgentSessionHostCapabilityState = !input.hostCapabilities
    ? 'unknown'
    : input.hostCapabilities.includes(AGENT_SESSION_CREATE_FORK_RUNTIME_CAPABILITY)
      ? 'supported'
      : 'unsupported'
  const inheritedOriginal: StructuredAgentSessionHostCapabilityState =
    !input.hostCapabilities || input.hostStatusPending
      ? 'unknown'
      : input.hostCapabilities.includes(AGENT_SESSION_CREATE_FORK_ORIGINAL_RUNTIME_CAPABILITY)
        ? 'supported'
        : 'unsupported'
  const registered = useMobileRegisteredAgent(input.client, host === 'supported', input.agent)
  const support = useMemo(
    () => nativeChatForkSupport(host, registered, input.sessionForkSupport, inheritedOriginal),
    [host, registered, input.sessionForkSupport, inheritedOriginal]
  )
  const { messages, turnJournal, agentWorking, sessionId, agent, createFork } = input
  const { client, createNewChat, captureComposer } = input
  // A streamed text change leaves turn identity, forkable rows and the /clear boundary intact.
  const structure = projectionBesideStreamedText(messages)
  const items = turnJournal && rowsBesideStreamedText(turnJournal.items)
  const { submissions, latestTurn, working } = turnJournal ?? {}
  // nativeChatRowOffersFork only uses turn keys to exclude live replies or require the latest turn.
  const needsTurnKeys = agentWorking || (support.kind === 'known' && support.fork === 'tip')
  const turns = useMemo(() => {
    if (!needsTurnKeys || !items?.length || !submissions) {
      return null
    }
    const membership = nativeChatTurnMembership(structure, {
      items,
      submissions,
      latestTurn,
      working
    })
    const keyById = new Map<string, string | undefined>()
    structure.forEach((message, index) => {
      keyById.set(message.id, membership.turnKeys[index])
    })
    return {
      keyById,
      liveTurnKey: membership.liveTurnKey,
      latestTurnKey: membership.turnKeys.findLast((key) => key !== undefined)
    }
  }, [items, submissions, latestTurn, working, structure, needsTurnKeys])
  const { forkableItemIds, inheritedThroughSequence, contextFloorSequence } = useMemo(
    () => ({
      ...nativeChatForkInventory(items ?? []),
      contextFloorSequence: latestAgentSessionContextClearSequence(items ?? [])
    }),
    [items]
  )
  // Reserved at the press, before any await, so a second press never starts a second fork.
  const inFlight = useRef(false)
  const [pending, setPending] = useState(false)
  const offerFor = useCallback(
    (message: NativeChatMessage): MobileNativeChatForkOffer => {
      if (!mobileNativeChatRowHoldsForkSlot(message)) {
        return 'hidden'
      }
      const turnKey = turns?.keyById.get(message.id)
      const offered =
        !!sessionId &&
        isTuiAgent(agent ?? '') &&
        nativeChatRowOffersFork(
          {
            message,
            inSubagentSection: false,
            turnWorking: agentWorking && (turnKey === undefined || turnKey === turns?.liveTurnKey),
            inLatestTurn: turnKey !== undefined && turnKey === turns?.latestTurnKey
          },
          { support, contextFloorSequence, forkableItemIds, inheritedThroughSequence }
        )
      return !offered
        ? 'reserved'
        : pending || support.kind === 'unknown'
          ? 'disabled'
          : 'available'
    },
    [
      agent,
      agentWorking,
      contextFloorSequence,
      forkableItemIds,
      inheritedThroughSequence,
      pending,
      sessionId,
      support,
      turns
    ]
  )
  const runLaunch = useCallback(<T>(task: () => Promise<T>): Promise<T> => {
    inFlight.current = true
    setPending(true)
    return task().finally(() => {
      inFlight.current = false
      setPending(false)
    })
  }, [])
  const fork = useCallback(
    (message: NativeChatMessage) => {
      if (
        inFlight.current ||
        offerFor(message) !== 'available' ||
        !sessionId ||
        !agent ||
        !isTuiAgent(agent)
      ) {
        return
      }
      void runLaunch(() => createFork(agent, { sessionId, throughItemId: message.id }))
    },
    [agent, createFork, offerFor, runLaunch, sessionId]
  )
  const startNewChatWithMessage = useCallback(
    (message: NativeChatMessage, onCopy?: CopyTextCallback) => {
      if (!inFlight.current && client && agent && isTuiAgent(agent)) {
        void runLaunch(() => createNewChat(agent, message, onCopy))
      }
    },
    [agent, client, createNewChat, runLaunch]
  )
  const commandOffered = useCallback(
    () => support.kind === 'known' && !!sessionId && isTuiAgent(agent ?? ''),
    [agent, sessionId, support]
  )
  const commandPending = useCallback(
    () => support.kind === 'unknown' && isTuiAgent(agent ?? ''),
    [agent, support]
  )
  const latestForkPoint = useCallback(():
    | NativeChatMessage
    | Exclude<MobileNativeChatForkLatestOutcome, 'started'> => {
    if (inFlight.current) {
      return 'pending'
    }
    return (
      messages.findLast((message) => offerFor(message) === 'available') ??
      (agentWorking ? 'working' : 'none')
    )
  }, [agentWorking, messages, offerFor])
  const forkLatest = useCallback((): MobileNativeChatForkLatestOutcome => {
    const through = latestForkPoint()
    if (typeof through === 'string') {
      return through
    }
    fork(through)
    return 'started'
  }, [fork, latestForkPoint])
  const sideChatRefusal = useCallback(() => {
    const through = latestForkPoint()
    return typeof through === 'string' ? through : null
  }, [latestForkPoint])
  const openSideChat = useCallback<MobileNativeChatFork['openSideChat']>(
    async (carry) => {
      const through = latestForkPoint()
      if (typeof through === 'string' || !sessionId || !agent || !isTuiAgent(agent)) {
        return false
      }
      const branch = { sessionId, throughItemId: through.id }
      return runLaunch(() =>
        'draft' in carry
          ? createFork(agent, branch, carry.draft)
          : createFork(agent, {
              ...branch,
              question: { text: carry.question, attachments: [] }
            })
      )
    },
    [agent, createFork, latestForkPoint, runLaunch, sessionId]
  )
  const sideChatHost = input.hostCapabilities?.includes(
    AGENT_SESSION_CREATE_MESSAGE_RUNTIME_CAPABILITY
  )
  const sideChatOffer = useCallback((): MobileNativeChatSideChatOffer => {
    if (!sideChatHost || !commandOffered()) {
      return 'hidden'
    }
    return pending ? 'pending' : 'available'
  }, [commandOffered, pending, sideChatHost])
  const sendToSideChat = useCallback<MobileNativeChatFork['sendToSideChat']>(
    async (question, take) => {
      if (inFlight.current || sideChatOffer() !== 'available' || !sessionId) {
        return false
      }
      if (!agent || !isTuiAgent(agent)) {
        return false
      }
      // Capture the original chat before the queue write can race a tab switch.
      const restore = captureComposer()
      const through = messages.findLast((message) => offerFor(message) === 'available')
      const branch: MobileChatBranch = through
        ? { sessionId, throughItemId: through.id, question }
        : {
            sessionId,
            question: withQueuedSideChatContext(
              question,
              turnJournal?.items ?? [],
              contextFloorSequence
            )
          }
      return runLaunch(async () => {
        // A lost reply may mean the card is gone: its text goes back to the box, never on to a chat.
        if (!(await take(() => restore(question)))) {
          return false
        }
        let opened = false
        try {
          opened = await createFork(agent, branch)
          return opened
        } finally {
          if (!opened) {
            restore(question)
          }
        }
      })
    },
    [
      agent,
      captureComposer,
      contextFloorSequence,
      createFork,
      messages,
      offerFor,
      runLaunch,
      sessionId,
      sideChatOffer,
      turnJournal
    ]
  )
  // One stable value: each button re-renders only when its own offer changes, not on every
  // streamed revision of the transcript.
  const current = useMemo(
    () => ({
      offerFor,
      fork,
      newChatOffer: (): 'hidden' | 'disabled' | 'available' =>
        !client || !agent || !isTuiAgent(agent) ? 'hidden' : pending ? 'disabled' : 'available',
      startNewChatWithMessage,
      commandOffered,
      commandPending,
      forkLatest,
      sideChatOffer,
      sideChatRefusal,
      openSideChat,
      sendToSideChat
    }),
    [
      agent,
      client,
      commandOffered,
      commandPending,
      fork,
      forkLatest,
      offerFor,
      openSideChat,
      pending,
      sendToSideChat,
      sideChatOffer,
      sideChatRefusal,
      startNewChatWithMessage
    ]
  )
  const latest = useRef(current)
  const listeners = useRef(new Set<() => void>())
  useLayoutEffect(() => {
    latest.current = current
    for (const listener of listeners.current) {
      listener()
    }
  }, [current])
  return useMemo(
    () => ({
      subscribe: (listener) => {
        listeners.current.add(listener)
        return () => listeners.current.delete(listener)
      },
      offerFor: (message) => latest.current.offerFor(message),
      fork: (message) => latest.current.fork(message),
      newChatOffer: () => latest.current.newChatOffer(),
      startNewChatWithMessage: (m, onCopy) => latest.current.startNewChatWithMessage(m, onCopy),
      commandOffered: () => latest.current.commandOffered(),
      commandPending: () => latest.current.commandPending(),
      forkLatest: () => latest.current.forkLatest(),
      sideChatOffer: () => latest.current.sideChatOffer(),
      sideChatRefusal: () => latest.current.sideChatRefusal(),
      openSideChat: (carry) => latest.current.openSideChat(carry),
      sendToSideChat: (question, take) => latest.current.sendToSideChat(question, take)
    }),
    []
  )
}
