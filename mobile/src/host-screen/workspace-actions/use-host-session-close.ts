import { useCallback, useEffect, useRef, useState } from 'react'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { mobileAgentHostKey } from '../../agents/mobile-agent-host-context'
import { translate } from '../../i18n/mobile-i18n'
import { mobileSessionTabStopKind } from '../../session/tabs/mobile-session-tab-stop'
import {
  deleteUnsentInTab,
  loadUnsentInWorkspace,
  unsentInTab
} from '../../session/native-chat/composer/drafts/mobile-native-chat-closing-tab-drafts'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import {
  sessionDotState,
  sessionRowLines
} from '../../worktree/row-presentation/simple-session-row-state'
import { rpcClientForExecutionHost } from '../../worktree/execution-hosts/execution-host-scoped-rpc-client'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import {
  closeListedSession,
  closesPinned,
  closingAsks,
  exceedsAgreed,
  findListedSession,
  sameSession,
  type ListedSession
} from './host-session-close-target'

// A list read already in flight can still name a closed session; a reopened one shows again after this.
const CLOSED_SESSION_HOLD_MS = 5_000

type CloseTarget = {
  hostId: string | undefined
  row: Worktree
  agent: RuntimeWorktreeAgentRow
  title: string
}
type CloseQuestion = CloseTarget & { session: ListedSession }

const closingKey = (hostId: string | undefined, row: Worktree, paneKey: string) =>
  [hostId, getWorktreeRowIdentity(row), paneKey].join('\u0000')

/** Changes with every reconnect, whether in place or over another path. */
const connectionOf = (client: RpcClient) =>
  `${client.getGeneration?.()} ${client.getLastConnectedAt()}`

/** Closes one session's tab at the workspace's owner. A pinned one, one holding an unsent message, or an agent
 *  mid-turn or mid-question, asks first. */
export function useHostSessionClose(args: {
  client: RpcClient | null
  hostId: string | undefined
  hidden: boolean
  hostCapabilities: readonly string[]
  fetchWorktrees: (options?: { servers?: boolean }) => Promise<void>
  showToast: (message: string) => void
}) {
  const { client: hostClient, hostId, hostCapabilities, fetchWorktrees, showToast } = args
  const [confirm, setConfirm] = useState<CloseQuestion | null>(null)
  const [closingSessions, setClosingSessions] = useState<ReadonlySet<string>>(() => new Set())
  // Every session being closed, with its hold's timer once closed.
  const held = useRef(new Map<string, ReturnType<typeof setTimeout> | null>())
  // A question about another computer's session, or behind a shut sidebar, is dropped.
  if (confirm && (args.hidden || confirm.hostId !== hostId)) {
    setConfirm(null)
  }
  const shownHostId = useRef(hostId)
  useEffect(() => {
    shownHostId.current = hostId
  }, [hostId])
  useEffect(() => {
    const timers = held.current
    return () => timers.forEach((timer) => timer && clearTimeout(timer))
  }, [])

  /** `agreed`: the question the user said yes to. */
  const close = useCallback(
    async (target: CloseTarget, agreed?: CloseQuestion) => {
      const { row, agent } = target
      const key = closingKey(target.hostId, row, agent.paneKey)
      if (held.current.has(key)) {
        return
      }
      held.current.set(key, null)
      const showHidden = (hidden: boolean) =>
        setClosingSessions((current) => {
          const next = new Set(current)
          if (hidden) {
            next.add(key)
          } else {
            next.delete(key)
          }
          return next
        })
      const release = () => {
        held.current.delete(key)
        showHidden(false)
      }
      const servers = row.hostId?.startsWith('runtime:') === true
      const fail = (message: string) => {
        release()
        if (shownHostId.current === target.hostId) {
          showToast(message)
        }
        void fetchWorktrees({ servers })
      }
      const failGone = () =>
        fail(translate('hostScreen.closeSession.noTab', 'This session has no open tab.'))
      const ask = (session: ListedSession) => {
        release()
        // A question already up keeps its button; this session just stays open.
        setConfirm((current) => current ?? { ...target, session })
      }
      try {
        const owner =
          hostClient && rpcClientForExecutionHost(hostClient, hostCapabilities, row.hostId)
        if (!owner) {
          throw new Error('host_unavailable')
        }
        const connection = connectionOf(owner)
        // First, so nothing slow sits between reading the tab and closing it.
        await loadUnsentInWorkspace(target.hostId, row.worktreeId)
        const rowStops = agreed
          ? null
          : mobileSessionTabStopKind(sessionDotState(agent, Date.now()))
        const find = () =>
          findListedSession(owner, row, agent, rowStops, (tabId) =>
            unsentInTab(target.hostId, row.worktreeId, tabId)
          )
        const session = await find()
        if (session === 'gone' || (agreed && !sameSession(session, agreed.session))) {
          failGone()
          return
        }
        if (agreed ? exceedsAgreed(session, agreed.session) : closingAsks(session)) {
          ask(session)
          return
        }
        const force = session.pinned && !session.onePane
        if (force && !(await closesPinned(owner, session, servers ? null : hostCapabilities))) {
          fail(
            translate(
              'hostScreen.closeSession.unpinFirst',
              'Unpin this session first, then close it.'
            )
          )
          return
        }
        // A swipe from before the link dropped closes nothing once it is back.
        if (connectionOf(owner) !== connection) {
          throw new Error('host_reconnected')
        }
        showHidden(true)
        const outcome = await closeListedSession(
          owner,
          row,
          session,
          agreed?.session.pinned === true,
          force
        )
        if (outcome === 'pinned') {
          // Pinned since it was listed; a split may also be down to this pane by now.
          const now = await find().catch(() => session)
          if (now === 'gone' || !sameSession(now, session)) {
            failGone()
            return
          }
          ask({ ...now, pinned: true })
          return
        }
        if (outcome === 'refused') {
          throw new Error('close_refused')
        }
        if (agreed?.session.unsent) {
          deleteUnsentInTab(target.hostId, row.worktreeId, session.tabId, outcome === 'closed')
        }
        void fetchWorktrees({ servers })
        held.current.set(key, setTimeout(release, CLOSED_SESSION_HOLD_MS))
      } catch {
        fail(translate('session.useCloseActions.closeFailed', "Couldn't close the tab. Try again."))
      }
    },
    [hostClient, hostCapabilities, fetchWorktrees, showToast]
  )

  const requestSessionClose = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) =>
      void close({
        hostId,
        row,
        agent,
        title: sessionRowLines(agent, mobileAgentHostKey(hostId, row.hostId)).title
      }),
    [close, hostId]
  )

  const confirmSessionClose = useCallback(() => {
    setConfirm(null)
    if (confirm) {
      void close(confirm, confirm)
    }
  }, [close, confirm])
  const cancelSessionClose = useCallback(() => setConfirm(null), [])

  /** The row without the sessions being closed; the same row when it has none. */
  const withoutClosingSessions = useCallback(
    (row: Worktree): Worktree => {
      const isClosing = ({ paneKey }: RuntimeWorktreeAgentRow) =>
        closingSessions.has(closingKey(hostId, row, paneKey))
      return closingSessions.size > 0 && row.agents?.some(isClosing)
        ? { ...row, agents: row.agents.filter((agent) => !isClosing(agent)) }
        : row
    },
    [closingSessions, hostId]
  )

  return {
    requestSessionClose,
    sessionCloseConfirm: confirm,
    confirmSessionClose,
    cancelSessionClose,
    withoutClosingSessions
  }
}
