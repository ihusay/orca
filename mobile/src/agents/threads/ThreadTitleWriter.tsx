import { useCallback, useLayoutEffect, useMemo } from 'react'
import type { MobileHomeData } from '../../home/use-mobile-home-data'
import type { SessionTitleSubject } from '../../session/title/session-title-subject'
import {
  useSessionTitleWrites,
  type SessionTitleWrites
} from '../../session/title/use-session-title-writes'
import type { ConnectionState } from '../../transport/connection/connection-state'
import { useHostStatusGates } from '../../transport/connection/host-status-gates'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'

export type ThreadTitleWrites = SessionTitleWrites

/** One computer's title writes, handed up. It draws nothing: it stays mounted while a rename waits for that
 *  computer's answer, after the sheet that sent it has gone. */
export function ThreadTitleWriter({
  hostId,
  client,
  connState,
  refetchWrittenAgents,
  showToast,
  onWrites,
  onWriting
}: Pick<MobileHomeData, 'refetchWrittenAgents'> & {
  hostId: string
  client: RpcClient | null
  connState: ConnectionState
  showToast: (message: string) => void
  onWrites: (hostId: string, writes: ThreadTitleWrites | null) => void
  onWriting: (hostId: string, started: boolean) => void
}) {
  const { hostCapabilities } = useHostStatusGates({ hostId, client, connState })
  const readTitle = useCallback(
    ({ executionHost }: SessionTitleSubject) => refetchWrittenAgents(hostId, executionHost),
    [hostId, refetchWrittenAgents]
  )
  const { rename, regenerate, renameBlocked } = useSessionTitleWrites({
    hostId,
    client,
    hostCapabilities,
    readTitle,
    showToast
  })
  const { chat, terminal } = renameBlocked
  const writes = useMemo<ThreadTitleWrites>(
    () => ({
      rename: async (...args) => {
        onWriting(hostId, true)
        try {
          await rename(...args)
        } finally {
          onWriting(hostId, false)
        }
      },
      regenerate,
      renameBlocked: { chat, terminal }
    }),
    [chat, hostId, onWriting, regenerate, rename, terminal]
  )
  // Before paint, so the sheet never draws a frame as if its computer were offline.
  useLayoutEffect(() => onWrites(hostId, writes), [hostId, onWrites, writes])
  useLayoutEffect(() => () => onWrites(hostId, null), [hostId, onWrites])
  return null
}
