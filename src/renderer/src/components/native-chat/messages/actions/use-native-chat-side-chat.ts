import { useCallback, useContext, useLayoutEffect, useMemo } from 'react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  NativeChatForkContext,
  NativeChatSideChatForkPointContext
} from './native-chat-fork-context'
import type {
  NativeChatSideChatForkOffer,
  NativeChatSideChatForkPoint
} from './native-chat-side-chat-fork-point'
import type { NativeChatForkSurface } from './use-native-chat-fork'
import type { NativeChatSideChatQuestion } from '#shared/native-chat/input/commands/native-chat-side-chat-command'
import { useNativeChatViewGuard } from '../../pane/ownership/native-chat-view-memory'

// Nothing drawn yet means no response to fork through.
const NO_REPLY: NativeChatSideChatForkPoint = { kind: 'no-reply' }

function samePoint(a: NativeChatSideChatForkPoint, b: NativeChatSideChatForkPoint): boolean {
  return a.kind === 'ready' && b.kind === 'ready'
    ? a.throughItemId === b.throughItemId
    : a.kind === b.kind
}

/** `/btw`: fork the chat through its newest finished response and ask there, beside the chat. */
export type NativeChatSideChat = {
  /** Why no side chat can start now. */
  notReadyReason: string | null
  /** A queued message can start beside the first turn without waiting for it to finish. */
  queued?: {
    notReadyReason: string | null
    open: (question: NativeChatSideChatQuestion) => Promise<boolean>
  }
  /** A fork from this chat is opening, from its Send until it opened or failed. */
  opening: boolean
  /** The newest finished response a fork can copy through now; a running reply never is one. */
  finishedForkItemId: string | null
  /** Starts one; the reason when it can't start now, else whether it started (with a question:
   *  whether the question went out). */
  open: (
    question: string
  ) => Promise<{ refused: string } | { started: boolean; sessionId?: string }>
  /** The transcript's newest response that offers Fork, as drawn; null once it draws nothing. */
  reportForkPoint: (point: NativeChatSideChatForkPoint | null) => void
}

/** Undefined where Orca can't fork this chat, so `/btw` stays the agent's. */
export function useNativeChatSideChat(
  fork: NativeChatForkSurface | undefined
): NativeChatSideChat | undefined {
  // Kept with the chat tab: a chat switched back to reports the same point and redraws nothing.
  const [point, setPoint] = useNativeChatViewGuard('side-chat-fork-point', NO_REPLY)
  const reportForkPoint = useCallback(
    (next: NativeChatSideChatForkPoint | null) =>
      setPoint((last) => {
        // A ready point outlives its transcript: it counts only while the chat still has that row.
        const point = next ?? (last.kind === 'ready' ? last : NO_REPLY)
        return samePoint(last, point) ? last : point
      }),
    [setPoint]
  )
  const t = useTranslate()
  return useMemo(() => {
    if (!fork) {
      return undefined
    }
    // A rewind may have dropped the reported response before the list said so.
    const finishedForkItemId =
      point.kind === 'ready' && fork.forkableItemIds.has(point.throughItemId)
        ? point.throughItemId
        : null
    const queuedNotReadyReason =
      fork.pendingItemId !== null
        ? t('components.native-chat.fork.pending', 'Forking this chat…')
        : fork.support.kind === 'unknown'
          ? t(
              'components.native-chat.sideChat.notReady',
              'Side chats are not ready yet. Try again in a moment.'
            )
          : null
    const notReadyReason =
      queuedNotReadyReason ??
      (finishedForkItemId
        ? null
        : sideChatRefusal(point.kind === 'ready' ? { kind: 'no-reply' } : point, t))
    return {
      notReadyReason,
      queued: {
        notReadyReason: queuedNotReadyReason,
        open: async (question) => {
          if (queuedNotReadyReason !== null) {
            return false
          }
          const outcome = await fork.request(finishedForkItemId, { question })
          return outcome?.question === 'sent'
        }
      },
      opening: fork.pendingItemId !== null,
      finishedForkItemId,
      reportForkPoint,
      open: async (text) => {
        if (notReadyReason !== null) {
          return { refused: notReadyReason }
        }
        const outcome = await fork.request(finishedForkItemId, text ? { question: text } : {})
        return {
          started: text
            ? outcome?.question === 'sent'
            : outcome?.chat !== undefined && !outcome.unconfirmed,
          ...(outcome?.chat ? { sessionId: outcome.chat.sessionId } : {})
        }
      }
    }
  }, [fork, point, reportForkPoint, t])
}

/** What the transcript needs to find the response `/btw` forks through; undefined where nothing
 *  listens, so it does no fork work at all. */
export function useNativeChatSideChatForkOffer(
  latestTurnKey: string | undefined
): NativeChatSideChatForkOffer | undefined {
  const fork = useContext(NativeChatForkContext)
  const listening = useContext(NativeChatSideChatForkPointContext) !== undefined
  const mode = fork?.support.kind === 'known' ? fork.support.fork : undefined
  const inheritedOriginal =
    fork?.support.kind === 'known' && fork.support.inheritedOriginal === true
  const forkableItemIds = fork?.forkableItemIds
  const contextFloorSequence = fork?.contextFloorSequence
  const inheritedThroughSequence = fork?.inheritedThroughSequence
  return useMemo(
    () =>
      listening && mode && forkableItemIds && contextFloorSequence !== undefined
        ? {
            chat: {
              support: { kind: 'known', fork: mode, inheritedOriginal },
              contextFloorSequence,
              forkableItemIds,
              inheritedThroughSequence
            },
            latestTurnKey
          }
        : undefined,
    [
      contextFloorSequence,
      forkableItemIds,
      inheritedThroughSequence,
      inheritedOriginal,
      latestTurnKey,
      listening,
      mode
    ]
  )
}

/** Tells `/btw` where the drawn transcript offers Fork, each time that changes. */
export function useNativeChatSideChatForkPointReport(
  point: NativeChatSideChatForkPoint | null
): void {
  const report = useContext(NativeChatSideChatForkPointContext)
  const kind = point?.kind
  const throughItemId = point?.kind === 'ready' ? point.throughItemId : undefined
  useLayoutEffect(() => {
    if (kind === 'ready' && throughItemId) {
      report?.({ kind, throughItemId })
    } else if (kind === 'reply-running' || kind === 'no-reply') {
      report?.({ kind })
    }
  }, [kind, report, throughItemId])
  // An unmounted transcript (an empty conversation) has nothing to fork.
  useLayoutEffect(() => () => report?.(null), [report])
}

function sideChatRefusal(
  point: Exclude<NativeChatSideChatForkPoint, { kind: 'ready' }>,
  t: Translate
): string {
  if (point.kind === 'reply-running') {
    return t('components.native-chat.sideChat.replyRunning', 'Available when this reply finishes.')
  }
  return t('components.native-chat.sideChat.noReply', 'Available after the first reply.')
}
