// The hosts the workspace lists show once the user turns this computer off as a host: their own
// choice without it, or every other known host when they chose all.
import { buildExecutionHostRegistry } from '../../../../../shared/execution-host/execution-host-registry'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId,
  type ExecutionHostScope
} from '../../../../../shared/execution-host/execution-host'
import { isLocalRuntimeDisabled } from '../../../../../shared/execution-host/local-runtime-setting'
import { resolveVisibleWorkspaceHostIds } from '../../../../../shared/workspace-view/workspace-host-visibility'
import type { AppState } from '@/store/types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { VisibleWorkspaceHostIds } from '../../../../../shared/ui-chrome/ui-chrome-types'

type VisibleHostInputs = Pick<
  AppState,
  'settings' | 'repos' | 'sshTargetLabels' | 'runtimeEnvironments' | 'visibleWorkspaceHostIds'
> & { workspaceHostScope: ExecutionHostScope }

const EMPTY: ExecutionHostId[] = []

let cached:
  | { inputs: VisibleHostInputs; disabled: boolean; result: VisibleWorkspaceHostIds }
  | undefined

function sameInputs(a: VisibleHostInputs, b: VisibleHostInputs): boolean {
  return (
    a.repos === b.repos &&
    a.sshTargetLabels === b.sshTargetLabels &&
    a.runtimeEnvironments === b.runtimeEnvironments &&
    a.visibleWorkspaceHostIds === b.visibleWorkspaceHostIds &&
    a.workspaceHostScope === b.workspaceHostScope
  )
}

/** The saved host list, unchanged while this computer is a host; stable while its inputs are. */
export function selectVisibleWorkspaceHostIds(state: VisibleHostInputs): VisibleWorkspaceHostIds {
  const disabled = isLocalRuntimeDisabled(state.settings)
  if (!disabled) {
    return state.visibleWorkspaceHostIds
  }
  if (cached && cached.disabled === disabled && sameInputs(cached.inputs, state)) {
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
      : buildExecutionHostRegistry({
          repos: state.repos,
          settings: state.settings,
          sshTargetLabels: state.sshTargetLabels,
          runtimeEnvironments: state.runtimeEnvironments,
          includeLocal: false
        }).map((host) => host.id)
  const result = ids.length > 0 ? ids : EMPTY
  cached = { inputs: { ...state }, disabled, result }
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
