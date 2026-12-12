// The hosts the workspace lists show once the user turns this computer off as a host: their own
// choice without it, or every other known host when they chose all.
import { buildExecutionHostRegistry } from '#shared/execution-host/execution-host-registry'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId,
  type ExecutionHostScope
} from '#shared/execution-host/execution-host'
import { isLocalRuntimeDisabled } from '#shared/execution-host/local-runtime-setting'
import { resolveVisibleWorkspaceHostIds } from '#shared/workspace-view/workspace-host-visibility'
import type { AppState } from '@/store/types'
import type { Repo } from '#shared/repository/repo-types'
import type { VisibleWorkspaceHostIds } from '#shared/ui-chrome/ui-chrome-types'

type VisibleHostInputs = Pick<
  AppState,
  'settings' | 'repos' | 'sshTargetLabels' | 'runtimeEnvironments' | 'visibleWorkspaceHostIds'
> & { workspaceHostScope: ExecutionHostScope }

// An empty list would read as "every host", this computer included; no host has this id.
const NO_HOST: ExecutionHostId[] = [toRuntimeExecutionHostId('no-host')]

/** Every host but this computer. The registry leaves out a VM's own SSH host, which its project names. */
export function hostIdsWithoutLocal(
  listed: readonly { id: ExecutionHostId }[],
  repos: readonly Pick<Repo, 'connectionId' | 'executionHostId'>[]
): ExecutionHostId[] {
  const ids = new Set([...listed.map((host) => host.id), ...repos.map(getRepoExecutionHostId)])
  ids.delete(LOCAL_EXECUTION_HOST_ID)
  return ids.size > 0 ? [...ids] : NO_HOST
}

let cached: { inputs: VisibleHostInputs; result: VisibleWorkspaceHostIds } | undefined

function sameInputs(a: VisibleHostInputs, b: VisibleHostInputs): boolean {
  return (
    a.settings === b.settings &&
    a.repos === b.repos &&
    a.sshTargetLabels === b.sshTargetLabels &&
    a.runtimeEnvironments === b.runtimeEnvironments &&
    a.visibleWorkspaceHostIds === b.visibleWorkspaceHostIds &&
    a.workspaceHostScope === b.workspaceHostScope
  )
}

/** The saved host list, unchanged while this computer is a host; stable while its inputs are. */
export function selectVisibleWorkspaceHostIds(state: VisibleHostInputs): VisibleWorkspaceHostIds {
  if (!isLocalRuntimeDisabled(state.settings)) {
    return state.visibleWorkspaceHostIds
  }
  if (cached && sameInputs(cached.inputs, state)) {
    return cached.result
  }
  const saved = resolveVisibleWorkspaceHostIds(
    state.visibleWorkspaceHostIds,
    state.workspaceHostScope
  )
  const savedWithoutLocal = saved?.filter((id) => id !== LOCAL_EXECUTION_HOST_ID) ?? []
  // A saved list that named only this computer shows every other host rather than none.
  const ids =
    savedWithoutLocal.length > 0
      ? savedWithoutLocal
      : hostIdsWithoutLocal(
          buildExecutionHostRegistry({
            repos: state.repos,
            settings: state.settings,
            sshTargetLabels: state.sshTargetLabels,
            runtimeEnvironments: state.runtimeEnvironments,
            includeLocal: false
          }),
          state.repos
        )
  // Any settings save recomputes this; the same hosts keep the same list, so nothing redraws for it.
  const previous = cached?.result
  const unchanged =
    previous?.length === ids.length && previous.every((id, index) => id === ids[index])
  const result = unchanged ? previous : ids
  cached = { inputs: { ...state }, result }
  return result
}

/** Whether the only host filter in force is the one hiding this computer. */
export function hostFilterOnlyHidesLocal(
  state: Pick<AppState, 'settings' | 'visibleWorkspaceHostIds'> & {
    workspaceHostScope: ExecutionHostScope
  }
): boolean {
  return (
    isLocalRuntimeDisabled(state.settings) &&
    resolveVisibleWorkspaceHostIds(state.visibleWorkspaceHostIds, state.workspaceHostScope) === null
  )
}

/** Repos without this computer's own checkouts once the user turned it off as a host. */
export function withoutHiddenLocalRepos<R extends Repo>(
  repos: readonly R[],
  settings: AppState['settings']
): readonly R[] {
  if (!isLocalRuntimeDisabled(settings)) {
    return repos
  }
  // A repo with no owner of its own is a legacy local checkout.
  return repos.filter((repo) => getRepoExecutionHostId(repo) !== LOCAL_EXECUTION_HOST_ID)
}
