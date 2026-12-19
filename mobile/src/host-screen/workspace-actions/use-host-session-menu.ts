import { useCallback, useState } from 'react'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import type { SessionTitleSubject } from '../../session/title/session-title-subject'
import { useSessionTitleWrites } from '../../session/title/use-session-title-writes'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

export type HostSessionTarget = {
  hostId: string | undefined
  row: Worktree
  agent: RuntimeWorktreeAgentRow
  /** Opened from the page's "More actions" button, which stands in for the row's swipes too. */
  swipes: boolean
}

/** The session whose long-press menu is open, and its title's writes, which outlive the menu. */
export function useHostSessionMenu({
  client,
  hostCapabilities,
  hostId,
  hidden,
  readWorktreesNow,
  showToast
}: {
  client: RpcClient | null
  hostCapabilities: readonly string[]
  hostId: string | undefined
  hidden: boolean
  readWorktreesNow: (servers: boolean) => Promise<boolean>
  showToast: (message: string) => void
}) {
  const [target, setTarget] = useState<HostSessionTarget | null>(null)
  if (target && (hidden || target.hostId !== hostId)) {
    setTarget(null)
  }
  const open = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) =>
      setTarget({ hostId, row, agent, swipes: false }),
    [hostId]
  )
  const openWithSwipes = useCallback(
    (row: Worktree, agent: RuntimeWorktreeAgentRow) =>
      setTarget({ hostId, row, agent, swipes: true }),
    [hostId]
  )
  const close = useCallback(() => setTarget(null), [])
  // A server's rows come from their own read, not the computer's.
  const readTitle = useCallback(
    async ({ executionHost }: SessionTitleSubject) => {
      await readWorktreesNow(executionHost?.startsWith('runtime:') === true)
    },
    [readWorktreesNow]
  )
  const titleWrites = useSessionTitleWrites({
    hostId,
    client,
    hostCapabilities,
    readTitle,
    showToast
  })
  return { target, open, openWithSwipes, close, titleWrites }
}
