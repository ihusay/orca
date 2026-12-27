import { useCallback, useEffect, useRef, useState } from 'react'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import { sendAgentActivity } from '../../agents/use-agent-activity-writes'
import { translate } from '../../i18n/mobile-i18n'
import { sessionTabPin } from '../../session/tabs/mobile-session-tab-write-operations'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { rpcClientForExecutionHost } from '../../worktree/execution-hosts/execution-host-scoped-rpc-client'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

/** A pin or read mark shown before its owner's list carries it. */
type Mark = { token: number; value: boolean; through?: number }

const markKey = (
  hostId: string | undefined,
  row: Worktree,
  kind: 'pin' | 'unread',
  id: string
): string => [hostId, getWorktreeRowIdentity(row), kind, id].join('\u0000')

/** The turn a read mark covers; the owner keeps the mark of a later one. */
const turnAt = ({ activity, stateStartedAt }: RuntimeWorktreeAgentRow): number =>
  Math.max(activity?.listed === true ? activity.sortAt : 0, stateStartedAt)

/** Pins and read marks set from the list, one at a time per session, at the workspace's owner. */
export function useHostSessionMarks(args: {
  client: RpcClient | null
  hostId: string | undefined
  hostCapabilities: readonly string[]
  hostName: string
  readWorktreesNow: (servers: boolean) => Promise<boolean>
  showToast: (message: string) => void
}) {
  const { client: hostClient, hostId, hostCapabilities, hostName, showToast } = args
  const { readWorktreesNow } = args
  const [marks, setMarks] = useState<ReadonlyMap<string, Mark>>(() => new Map())
  const shownHostId = useRef(hostId)
  useEffect(() => {
    shownHostId.current = hostId
  }, [hostId])
  const lastToken = useRef(0)
  const latest = useRef(new Map<string, number>())
  const queues = useRef(new Map<string, Promise<void>>())

  const write = useCallback(
    async (
      key: string,
      mark: Omit<Mark, 'token'>,
      row: Worktree,
      send: (owner: RpcClient) => Promise<unknown>,
      refused: (error: unknown) => string
    ) => {
      lastToken.current += 1
      const token = lastToken.current
      const isLatest = () => latest.current.get(key) === token
      latest.current.set(key, token)
      setMarks((current) => new Map(current).set(key, { ...mark, token }))
      const connection = hostClient?.getGeneration?.()
      const previous = queues.current.get(key)
      const run = async () => {
        await previous
        if (!isLatest()) {
          return
        }
        try {
          const owner =
            hostClient && rpcClientForExecutionHost(hostClient, hostCapabilities, row.hostId)
          if (
            !owner ||
            owner.getState() !== 'connected' ||
            hostClient.getGeneration?.() !== connection
          ) {
            throw new Error('host_unavailable')
          }
          await send(owner)
        } catch (error) {
          if (shownHostId.current === hostId) {
            showToast(refused(error))
          }
        }
        if (!isLatest()) {
          return
        }
        // Only a read begun after the write says what the owner kept; without one, its last list stands.
        await readWorktreesNow(row.hostId?.startsWith('runtime:') === true)
        if (isLatest()) {
          latest.current.delete(key)
          setMarks((current) => {
            const next = new Map(current)
            next.delete(key)
            return next
          })
        }
      }
      const done = run()
      queues.current.set(key, done)
      await done
      if (queues.current.get(key) === done) {
        queues.current.delete(key)
      }
    },
    [hostClient, hostId, hostCapabilities, readWorktreesNow, showToast]
  )

  const setSessionPinned = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow, pinned: boolean) => {
      const tabId = agent.tab?.pinTabId
      if (!tabId) {
        return
      }
      void write(
        markKey(hostId, row, 'pin', tabId),
        { value: pinned },
        row,
        async (owner) =>
          sessionTabPin.interpret(
            await sessionTabPin.request(
              owner,
              { worktree: `id:${row.worktreeId}`, tabId, isPinned: pinned },
              { failWhenDisconnected: true }
            )
          ),
        () =>
          pinned
            ? translate('hostScreen.sessionPin.pinFailed', "Couldn't pin the session. Try again.")
            : translate(
                'hostScreen.sessionPin.unpinFailed',
                "Couldn't unpin the session. Try again."
              )
      )
    },
    [hostId, write]
  )

  const setSessionRead = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow, read: boolean) => {
      const through = turnAt(agent)
      void write(
        markKey(hostId, row, 'unread', agent.paneKey),
        { value: !read, through },
        row,
        (owner) =>
          sendAgentActivity(
            owner,
            [agent.paneKey],
            { unread: !read },
            { failWhenDisconnected: true, upToTimestamp: through }
          ),
        (error) =>
          error instanceof Error && error.message.includes('agent_activity_needs_desktop_window')
            ? translate(
                'agents.activity.needsWindow',
                'Couldn’t update. Open Orca on {{desktop}}.',
                {
                  desktop: hostName
                }
              )
            : translate('agents.activity.failed', 'Couldn’t update the agent list.')
      )
    },
    [hostId, hostName, write]
  )

  /** The row with the marks just set; the same row when it has none. The order waits for the owner. */
  const withPendingMarks = useCallback(
    (row: Worktree): Worktree => {
      if (marks.size === 0 || !row.agents) {
        return row
      }
      let changed = false
      const agents = row.agents.map((agent) => {
        const { tab, activity } = agent
        const pin = tab && marks.get(markKey(hostId, row, 'pin', tab.pinTabId))
        const unread = marks.get(markKey(hostId, row, 'unread', agent.paneKey))
        const marked = unread && activity?.listed === true && turnAt(agent) <= (unread.through ?? 0)
        if (!pin && !marked) {
          return agent
        }
        changed = true
        return {
          ...agent,
          ...(pin ? { tab: { ...tab, pinned: pin.value } } : {}),
          ...(marked ? { activity: { ...activity, unread: unread.value } } : {})
        }
      })
      return changed ? { ...row, agents } : row
    },
    [hostId, marks]
  )

  return { setSessionPinned, setSessionRead, withPendingMarks }
}
