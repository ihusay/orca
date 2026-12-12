import {
  activeWorkspaceRowFilterKeys,
  NO_WORKSPACE_ROW_FILTERS,
  type WorkspaceRowFilters
} from '../../../../../../shared/workspace-view/workspace-row-filters'
import { resolveVisibleWorkspaceHostIds } from '../../../../../../shared/workspace-view/workspace-host-visibility'
import {
  withoutProjectAndHostFilters,
  type ProjectWindowScope
} from '../../../../../../shared/sidebar-list/project-window-scope'
import type { AppState } from '../../../../store/types'
import {
  hostFilterOnlyHidesLocal,
  selectVisibleWorkspaceHostIds
} from '@/runtime/hosts/local-runtime/visible-workspace-host-ids'
import type {
  ExecutionHostId,
  ExecutionHostScope
} from '../../../../../../shared/execution-host/execution-host'

export type SidebarFilterState = {
  showSleepingWorkspaces: boolean
  filterRepoIds: readonly string[]
  hideDefaultBranchWorkspace: boolean
  hideAutomationGeneratedWorkspaces: boolean
  hideCliCreatedWorkspaces: boolean
  hideDetachedHeadWorkspaces: boolean
  hideWorkspacesFromOtherDevices: boolean
  hidePoppedOutWorkspaces?: boolean
  /** Keeps each project's main workspace out of the "Hide sleeping" sweep; absent means on. */
  alwaysShowDefaultBranchWorkspace?: boolean
  visibleWorkspaceHostIds?: readonly ExecutionHostId[] | null
  workspaceHostScope?: ExecutionHostScope
  /** The host list only hides this computer, which the user turned off; not a filter to clear. */
  hostFilterOnlyHidesLocal?: boolean
}

export function sidebarWorkspaceRowFilters(
  state: SidebarFilterState,
  options?: { ignoreProjectAndHost?: boolean }
): WorkspaceRowFilters {
  const filters: WorkspaceRowFilters = {
    hideSleepingWorkspaces: !state.showSleepingWorkspaces,
    alwaysShowDefaultBranchWorkspace: state.alwaysShowDefaultBranchWorkspace,
    hideDefaultBranchWorkspace: state.hideDefaultBranchWorkspace,
    hideAutomationGeneratedWorkspaces: state.hideAutomationGeneratedWorkspaces,
    hideCliCreatedWorkspaces: state.hideCliCreatedWorkspaces,
    hideDetachedHeadWorkspaces: state.hideDetachedHeadWorkspaces,
    hideWorkspacesFromOtherDevices: state.hideWorkspacesFromOtherDevices,
    filterRepoIds: state.filterRepoIds,
    visibleHostIds: resolveVisibleWorkspaceHostIds(
      state.visibleWorkspaceHostIds,
      state.workspaceHostScope
    )
  }
  return options?.ignoreProjectAndHost ? withoutProjectAndHostFilters(filters) : filters
}

export const SIDEBAR_FILTER_KEYS = [
  'showSleepingWorkspaces',
  'filterRepoIds',
  'hideDefaultBranchWorkspace',
  'hideAutomationGeneratedWorkspaces',
  'hideCliCreatedWorkspaces',
  'hideDetachedHeadWorkspaces',
  'hideWorkspacesFromOtherDevices',
  'hidePoppedOutWorkspaces',
  'alwaysShowDefaultBranchWorkspace',
  'visibleWorkspaceHostIds',
  'workspaceHostScope',
  // Inputs to the effective host list once this computer is turned off as a host.
  'settings',
  'repos',
  'sshTargetLabels',
  'runtimeEnvironments'
] as const satisfies readonly (keyof AppState)[]

type StoreFilters = Pick<AppState, (typeof SIDEBAR_FILTER_KEYS)[number]>

type SelectedSidebarFilterState = Pick<
  AppState,
  Exclude<keyof SidebarFilterState, 'hostFilterOnlyHidesLocal'>
> &
  Pick<SidebarFilterState, 'hostFilterOnlyHidesLocal'>

let cachedSidebarFilterState: SelectedSidebarFilterState | undefined

/** The store fields behind the sidebar filters, referentially stable while unchanged. */
export function selectSidebarFilterState(state: StoreFilters): SelectedSidebarFilterState {
  const visibleWorkspaceHostIds = selectVisibleWorkspaceHostIds(state)
  const onlyHidesLocal = hostFilterOnlyHidesLocal(state)
  const cached = cachedSidebarFilterState
  if (
    cached &&
    cached.showSleepingWorkspaces === state.showSleepingWorkspaces &&
    cached.filterRepoIds === state.filterRepoIds &&
    cached.hideDefaultBranchWorkspace === state.hideDefaultBranchWorkspace &&
    cached.hideAutomationGeneratedWorkspaces === state.hideAutomationGeneratedWorkspaces &&
    cached.hideCliCreatedWorkspaces === state.hideCliCreatedWorkspaces &&
    cached.hideDetachedHeadWorkspaces === state.hideDetachedHeadWorkspaces &&
    cached.hideWorkspacesFromOtherDevices === state.hideWorkspacesFromOtherDevices &&
    cached.hidePoppedOutWorkspaces === state.hidePoppedOutWorkspaces &&
    cached.alwaysShowDefaultBranchWorkspace === state.alwaysShowDefaultBranchWorkspace &&
    cached.visibleWorkspaceHostIds === visibleWorkspaceHostIds &&
    cached.hostFilterOnlyHidesLocal === onlyHidesLocal &&
    cached.workspaceHostScope === state.workspaceHostScope
  ) {
    return cached
  }
  const next: SelectedSidebarFilterState = {
    showSleepingWorkspaces: state.showSleepingWorkspaces,
    filterRepoIds: state.filterRepoIds,
    hideDefaultBranchWorkspace: state.hideDefaultBranchWorkspace,
    hideAutomationGeneratedWorkspaces: state.hideAutomationGeneratedWorkspaces,
    hideCliCreatedWorkspaces: state.hideCliCreatedWorkspaces,
    hideDetachedHeadWorkspaces: state.hideDetachedHeadWorkspaces,
    hideWorkspacesFromOtherDevices: state.hideWorkspacesFromOtherDevices,
    hidePoppedOutWorkspaces: state.hidePoppedOutWorkspaces,
    alwaysShowDefaultBranchWorkspace: state.alwaysShowDefaultBranchWorkspace,
    visibleWorkspaceHostIds,
    hostFilterOnlyHidesLocal: onlyHidesLocal,
    workspaceHostScope: state.workspaceHostScope
  }
  cachedSidebarFilterState = next
  return next
}

export function getWindowSidebarFilters(
  filterState: SelectedSidebarFilterState,
  projectWindowScope?: ProjectWindowScope
): SelectedSidebarFilterState {
  const isTabScope = projectWindowScope?.kind === 'tab'
  return projectWindowScope
    ? {
        ...filterState,
        filterRepoIds: [],
        visibleWorkspaceHostIds: null,
        workspaceHostScope: 'all',
        hidePoppedOutWorkspaces: false,
        // Tab windows have no filter bar; inherited row filters must never hide the source workspace.
        ...(isTabScope
          ? {
              showSleepingWorkspaces: true,
              hideDefaultBranchWorkspace: false,
              hideAutomationGeneratedWorkspaces: false,
              hideCliCreatedWorkspaces: false,
              hideDetachedHeadWorkspaces: false,
              hideWorkspacesFromOtherDevices: false
            }
          : {})
      }
    : filterState
}

export function sidebarHasActiveFilters(
  state: SidebarFilterState,
  options?: { ignoreProjectAndHost?: boolean; ignorePoppedOut?: boolean }
): boolean {
  return (
    activeWorkspaceRowFilterKeys(sidebarWorkspaceRowFilters(state, options)).some(
      (key) => !(key === 'visibleHostIds' && state.hostFilterOnlyHidesLocal)
    ) ||
    (!options?.ignorePoppedOut && state.hidePoppedOutWorkspaces === true)
  )
}

export type SidebarFilterSetters = Pick<
  AppState,
  | 'setShowSleepingWorkspaces'
  | 'setAlwaysShowDefaultBranchWorkspace'
  | 'setHideDefaultBranchWorkspace'
  | 'setHideAutomationGeneratedWorkspaces'
  | 'setHideCliCreatedWorkspaces'
  | 'setHideDetachedHeadWorkspaces'
  | 'setHideWorkspacesFromOtherDevices'
  | 'setFilterRepoIds'
  | 'setVisibleWorkspaceHostIds'
> &
  Partial<Pick<AppState, 'setHidePoppedOutWorkspaces'>>

/** How each shared filter returns to its default; a new filter fails to compile until listed. */
const RESET_SIDEBAR_FILTER: Record<
  keyof WorkspaceRowFilters,
  (store: SidebarFilterSetters) => void
> = {
  hideSleepingWorkspaces: (store) =>
    store.setShowSleepingWorkspaces(!NO_WORKSPACE_ROW_FILTERS.hideSleepingWorkspaces),
  alwaysShowDefaultBranchWorkspace: (store) =>
    store.setAlwaysShowDefaultBranchWorkspace(
      NO_WORKSPACE_ROW_FILTERS.alwaysShowDefaultBranchWorkspace !== false
    ),
  hideDefaultBranchWorkspace: (store) =>
    store.setHideDefaultBranchWorkspace(NO_WORKSPACE_ROW_FILTERS.hideDefaultBranchWorkspace),
  hideAutomationGeneratedWorkspaces: (store) =>
    store.setHideAutomationGeneratedWorkspaces(
      NO_WORKSPACE_ROW_FILTERS.hideAutomationGeneratedWorkspaces
    ),
  hideCliCreatedWorkspaces: (store) =>
    store.setHideCliCreatedWorkspaces(NO_WORKSPACE_ROW_FILTERS.hideCliCreatedWorkspaces),
  hideDetachedHeadWorkspaces: (store) =>
    store.setHideDetachedHeadWorkspaces(NO_WORKSPACE_ROW_FILTERS.hideDetachedHeadWorkspaces),
  hideWorkspacesFromOtherDevices: (store) =>
    store.setHideWorkspacesFromOtherDevices(
      NO_WORKSPACE_ROW_FILTERS.hideWorkspacesFromOtherDevices
    ),
  filterRepoIds: (store) => store.setFilterRepoIds([...NO_WORKSPACE_ROW_FILTERS.filterRepoIds]),
  visibleHostIds: (store) => store.setVisibleWorkspaceHostIds(null)
}

/** Reset only active filters so an unfiltered click performs no writes. */
export function clearSidebarFilters(
  state: SidebarFilterState,
  store: SidebarFilterSetters,
  options?: { ignoreProjectAndHost?: boolean; ignorePoppedOut?: boolean }
): void {
  for (const key of activeWorkspaceRowFilterKeys(sidebarWorkspaceRowFilters(state, options))) {
    RESET_SIDEBAR_FILTER[key](store)
  }
  if (!options?.ignorePoppedOut && state.hidePoppedOutWorkspaces === true) {
    store.setHidePoppedOutWorkspaces?.(false)
  }
}
