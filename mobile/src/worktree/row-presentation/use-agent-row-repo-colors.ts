import {
  QueryClient,
  QueryClientContext,
  useQueries,
  type QueryObserverResult
} from '@tanstack/react-query'
import { useCallback, useContext, useMemo } from 'react'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { resolveRepoBadgeColor } from '#shared/repository/appearance/repo-badge-color'
import { repoMarkKey } from '#shared/repository/appearance/repo-mark-appearance'
import { getRepoIdFromWorktreeId } from '#shared/worktree/id'
import type { AgentListRow } from '../../agents/agent-list-rows'
import {
  hostRepoCatalogQuery,
  NO_HOST_LIST_INPUT,
  relayedHostRepoCatalogQuery,
  type HostRepoCatalog
} from '../../host-screen/catalog/host-list-queries'
import { hostObserverOptions } from '../../query/host-query'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { scopeRpcClientToExecutionHost } from '../execution-hosts/execution-host-scoped-rpc-client'

const FALLBACK_QUERY_CLIENT = new QueryClient()
const EMPTY_PLACES: readonly string[] = []

const execOf = (row: AgentListRow): ExecutionHostId =>
  row.entry.executionHost?.id ?? LOCAL_EXECUTION_HOST_ID
const placeKey = (hostId: string, exec: string): string => `${hostId}\n${exec}`

/** Looks up each Sessions row's configured repo badge color from the shared host repo catalog cache. */
export function useAgentRowRepoColors(
  rows: readonly AgentListRow[],
  clients: readonly { hostId: string; client: RpcClient }[],
  subscribed: boolean
): (row: AgentListRow) => string | undefined {
  const queryClient = useContext(QueryClientContext)
  const placeKeys = [
    ...new Set(rows.flatMap((row) => (!row.entry.bot ? [placeKey(row.hostId, execOf(row))] : [])))
  ]
    .sort()
    .join('\0')
  const places = useMemo(
    () => (queryClient && placeKeys ? placeKeys.split('\0') : EMPTY_PLACES),
    [queryClient, placeKeys]
  )
  const queries = useMemo(() => {
    if (!queryClient || places.length === 0) {
      return []
    }
    const byHost = new Map(clients.map((entry) => [entry.hostId, entry.client]))
    return places.map((place) => {
      const [hostId = '', execId] = place.split('\n')
      const exec = normalizeExecutionHostId(execId) ?? LOCAL_EXECUTION_HOST_ID
      const client = byHost.get(hostId) ?? null
      const options = hostObserverOptions(
        exec === LOCAL_EXECUTION_HOST_ID ? hostRepoCatalogQuery : relayedHostRepoCatalogQuery,
        client && exec !== LOCAL_EXECUTION_HOST_ID
          ? scopeRpcClientToExecutionHost(client, exec)
          : client,
        hostId,
        { exec },
        NO_HOST_LIST_INPUT
      )
      return exec === LOCAL_EXECUTION_HOST_ID ? options : { ...options, refetchInterval: 60_000 }
    })
  }, [queryClient, places, clients])
  const combine = useCallback(
    (results: QueryObserverResult<HostRepoCatalog>[]) => results.map((result) => result.data),
    []
  )
  const catalogs = useQueries(
    { queries, combine, subscribed: subscribed && Boolean(queryClient) },
    queryClient ?? FALLBACK_QUERY_CLIENT
  )
  const colorsByPlace = useMemo(
    () =>
      new Map(
        places.map((place, at) => {
          const byMark = new Map<string, string>()
          const byUniqueId = new Map<string, string | null>()
          for (const repo of catalogs[at]?.catalog ?? []) {
            const color = resolveRepoBadgeColor(repo.badgeColor)
            const key = repoMarkKey({ id: repo.id, executionHostId: getRepoExecutionHostId(repo) })
            byMark.set(key, color)
            byUniqueId.set(repo.id, byUniqueId.has(repo.id) ? null : color)
          }
          return [place, { byMark, byUniqueId }] as const
        })
      ),
    [places, catalogs]
  )
  return useCallback(
    (row) => {
      if (row.entry.bot) {
        return undefined
      }
      const exec = execOf(row)
      const colors = colorsByPlace.get(placeKey(row.hostId, exec))
      if (!colors) {
        return undefined
      }
      const id = getRepoIdFromWorktreeId(row.entry.worktreeId)
      return (
        colors.byMark.get(repoMarkKey({ id, executionHostId: exec })) ??
        colors.byMark.get(repoMarkKey({ id, executionHostId: LOCAL_EXECUTION_HOST_ID })) ??
        colors.byUniqueId.get(id) ??
        undefined
      )
    },
    [colorsByPlace]
  )
}
