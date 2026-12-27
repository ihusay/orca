import { useCallback, useEffect, useRef, useState } from 'react'
import * as z from 'zod'
import { sessionTabPaneKey } from '#shared/remote-runtime/session-graph/session-tab-pane-key'
import { isPlainRecord } from '#shared/validation/plain-record'
import { isEquivalentPaneKey } from '#shared/workspace-layout/stable-pane-id'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { translate } from '../../i18n/mobile-i18n'
import { mobileSessionTabStatus } from '../../session/tabs/mobile-session-tab-rows'
import { mobileSessionTabStopKind } from '../../session/tabs/mobile-session-tab-stop'
import type { MobileSessionTab } from '../../session/tabs/mobile-session-tabs'
import { sessionTabsListRead } from '../../session/tabs/mobile-session-tab-read-operations'
import { sessionTabClose } from '../../session/tabs/mobile-session-tab-write-operations'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { agentDotState } from '../../worktree/agent-lineage/agent-row-display'
import {
  sessionDotState,
  sessionRowLines
} from '../../worktree/row-presentation/simple-session-row-state'
import { rpcClientForExecutionHost } from '../../worktree/execution-hosts/execution-host-scoped-rpc-client'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

// A list read already in flight can still name a closed session; a reopened one shows again after this.
const CLOSED_SESSION_HOLD_MS = 5_000

const tabsSchema = z.looseObject({ tabs: z.array(z.custom<MobileSessionTab>(isPlainRecord)) })

type StopKind = NonNullable<ReturnType<typeof mobileSessionTabStopKind>>
type CloseTarget = { hostId: string | undefined; row: Worktree; paneKey: string; title: string }
/** The tab as it was when Close was tapped; the host refuses if another terminal took its pane since. */
type ListedTab = { tabId: string; terminal?: string }
type CloseQuestion = CloseTarget & { tab: ListedTab; kind: StopKind }

const closingKey = ({ hostId, row, paneKey }: Omit<CloseTarget, 'title'>) =>
  [hostId, getWorktreeRowIdentity(row), paneKey].join('\u0000')

async function findSessionTab(client: RpcClient, { row, paneKey }: CloseTarget) {
  const listed = sessionTabsListRead.interpret(
    await sessionTabsListRead.request(client, { worktree: `id:${row.worktreeId}` })
  )
  return tabsSchema.parse(listed).tabs.find((candidate) => {
    const key = sessionTabPaneKey(candidate)
    return key !== undefined && isEquivalentPaneKey(key, paneKey)
  })
}

async function closeListedTab(client: RpcClient, row: Worktree, tab: ListedTab): Promise<boolean> {
  const reply = sessionTabClose.interpret(
    await sessionTabClose.request(client, {
      worktree: `id:${row.worktreeId}`,
      reason: 'user',
      ...tab
    })
  )
  return reply.accepted && !reply.value.refused
}

/** Closes one session's tab at the workspace's owner; an agent mid-turn or mid-question asks first. */
export function useHostSessionClose(args: {
  client: RpcClient | null
  hostId: string | undefined
  hidden: boolean
  hostCapabilities: readonly string[]
  fetchWorktrees: () => Promise<void>
  setActionError: (message: string) => void
}) {
  const { client: hostClient, hostId, hostCapabilities, fetchWorktrees, setActionError } = args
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

  /** `rowKind`: what the row says closing would stop. `agreed`: the question the user said yes to. */
  const close = useCallback(
    async (target: CloseTarget, rowKind: StopKind | null, agreed?: CloseQuestion) => {
      const key = closingKey(target)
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
      // No list read after a failure: a fresh one clears the message at once.
      const fail = (message: string) => {
        release()
        if (shownHostId.current === target.hostId) {
          setActionError(message)
        }
      }
      try {
        const client =
          hostClient && rpcClientForExecutionHost(hostClient, hostCapabilities, target.row.hostId)
        if (!client) {
          throw new Error('host_unavailable')
        }
        let listed = agreed?.tab
        if (!listed) {
          const tab = await findSessionTab(client, target)
          if (!tab) {
            fail(translate('hostScreen.closeSession.noTab', 'This session has no open tab.'))
            return
          }
          const terminal = tab.type === 'terminal' ? tab.terminal : null
          listed = { tabId: tab.id, ...(terminal ? { terminal } : {}) }
          // The tab knows of a turn the row may not have heard of yet.
          const status = mobileSessionTabStatus(tab)
          const kind = status
            ? mobileSessionTabStopKind(agentDotState(status, Date.now()))
            : rowKind
          if (kind) {
            release()
            const question = { ...target, tab: listed, kind }
            // A question already up keeps its button; this session just stays open.
            setConfirm((current) => current ?? question)
            return
          }
        }
        // Asked about while it had no terminal handle to refuse by: one that has since started stays.
        if (agreed && !listed.terminal) {
          const now = await findSessionTab(client, target)
          if (now?.type === 'terminal' && now.terminal) {
            throw new Error('terminal_started')
          }
        }
        showHidden(true)
        if (!(await closeListedTab(client, target.row, listed))) {
          throw new Error('close_refused')
        }
        void fetchWorktrees()
        held.current.set(key, setTimeout(release, CLOSED_SESSION_HOLD_MS))
      } catch {
        fail(translate('session.useCloseActions.closeFailed', "Couldn't close the tab. Try again."))
      }
    },
    [hostClient, hostCapabilities, fetchWorktrees, setActionError]
  )

  const requestSessionClose = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) => {
      const { title } = sessionRowLines(agent)
      void close(
        { hostId, row, paneKey: agent.paneKey, title },
        mobileSessionTabStopKind(sessionDotState(agent, Date.now()))
      )
    },
    [close, hostId]
  )

  const confirmSessionClose = useCallback(() => {
    setConfirm(null)
    if (confirm) {
      void close(confirm, null, confirm)
    }
  }, [close, confirm])
  const cancelSessionClose = useCallback(() => setConfirm(null), [])

  /** The row without the sessions being closed; the same row when it has none. */
  const withoutClosingSessions = useCallback(
    (row: Worktree): Worktree => {
      const isClosing = ({ paneKey }: RuntimeWorktreeAgentRow) =>
        closingSessions.has(closingKey({ hostId, row, paneKey }))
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
