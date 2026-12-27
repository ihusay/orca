import { CancelledError, notifyManager, useQueryClient, type Query } from '@tanstack/react-query'
import { useCallback, type RefObject } from 'react'
import { hostScopeKey } from '../../query/host-query-key'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { hostServerWorkspacesQuery, hostWorktreeCatalogQuery } from './host-list-queries'

/** Ends with the query's running read, or the one that replaced it. */
async function settleRead(query: Query): Promise<boolean> {
  try {
    await query.fetch()
    return true
  } catch (error) {
    return error instanceof CancelledError && query.state.fetchStatus !== 'idle'
      ? settleRead(query)
      : false
  }
}

const nextReads = new WeakMap<Query, Promise<boolean>>()

/** A read begun after this call. One already out may answer from before it, so it is waited for;
 *  callers waiting on the same one share the read after it. */
function readAfterInFlight(query: Query): Promise<boolean> {
  if (query.state.fetchStatus === 'idle') {
    return settleRead(query)
  }
  const waiting = nextReads.get(query)
  if (waiting) {
    return waiting
  }
  const next = settleRead(query).then(() => {
    nextReads.delete(query)
    return query.isActive() && settleRead(query)
  })
  nextReads.set(query, next)
  return next
}

/** A whole read of the list begun now; ends once its rows are drawn, or false when it failed. */
export function useHostWorktreeRead(
  clientRef: RefObject<RpcClient | null>,
  hostId: string | undefined
): (servers: boolean) => Promise<boolean> {
  const queryClient = useQueryClient()
  return useCallback(
    async (servers: boolean): Promise<boolean> => {
      if (!hostId || clientRef.current?.getState() !== 'connected') {
        return false
      }
      const family = servers ? hostServerWorkspacesQuery.family : hostWorktreeCatalogQuery.family
      const filter = {
        queryKey: hostScopeKey(hostId),
        predicate: (query: Query) => query.queryKey[2] === family && query.isActive()
      }
      const reads = await Promise.all(
        queryClient.getQueryCache().findAll(filter).map(readAfterInFlight)
      )
      // Its observers hold the answer first, then an effect draws the rows from it.
      await new Promise<void>((resolve) => notifyManager.schedule(resolve))
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      return reads.length > 0 && reads.every(Boolean)
    },
    [clientRef, hostId, queryClient]
  )
}
