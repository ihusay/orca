import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { getProjectGroupingSettings } from '../../../../../shared/project/grouping/project-grouping-settings'
import { buildSidebarHostOptions } from '@/components/sidebar/worktree-list/controls/sidebar-host-options'
import { getProjectGroupExecutionHostIdForRows } from '../../../../../shared/sidebar-list/hosts/host-filtering'
import {
  buildPaletteFilterModel,
  buildPaletteProjectCatalog,
  listedPaletteRepos,
  buildPaletteSettingsFilterIndex
} from '@/components/cmd-j/palette-filter-options'
import {
  buildPaletteFilterPredicate,
  resolvePaletteSelection,
  buildPaletteSettingsFilterPredicate,
  expandPaletteFilterHostIds,
  isPaletteFilterActive
} from '@/components/cmd-j/palette-filter'
import { getRepoHostIdentity } from '../../../../../shared/repository/repo-host-identity'
import { getPaletteWorktreeExecutionHostId } from '@/lib/workspace/search/palette-repo-resolution'
import { getHostDisplayLabelOverrides } from '../../../../../shared/execution-host/host-setting-overrides'
import { getSettingsFocusedExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { hostIdsWithoutLocal } from '@/runtime/hosts/local-runtime/visible-workspace-host-ids'
import { isLocalRuntimeDisabled } from '#shared/execution-host/local-runtime-setting'
import type { WorktreeJumpPaletteLocalState } from '../state/use-worktree-jump-palette-local-state'
import type { WorktreeJumpPaletteStoreState } from '../state/use-worktree-jump-palette-store-state'

type WorktreeJumpPaletteFilterInput = Pick<
  WorktreeJumpPaletteStoreState,
  | 'repos'
  | 'settings'
  | 'sshTargetLabels'
  | 'sshConnectionStates'
  | 'runtimeEnvironments'
  | 'runtimeStatusByEnvironmentId'
  | 'workspaces'
  | 'projects'
  | 'projectHostSetups'
  | 'projectGroups'
> &
  Pick<WorktreeJumpPaletteLocalState, 'filterSelection'>

export function useWorktreeJumpPaletteFilter({
  repos,
  settings,
  sshTargetLabels,
  sshConnectionStates,
  runtimeEnvironments,
  runtimeStatusByEnvironmentId,
  workspaces,
  projects,
  projectHostSetups,
  projectGroups,
  filterSelection
}: WorktreeJumpPaletteFilterInput) {
  const repoByHostIdentity = useMemo(
    () => new Map(repos.map((repo) => [getRepoHostIdentity(repo), repo])),
    [repos]
  )
  const hostLabelOverrides = useMemo(() => getHostDisplayLabelOverrides(settings), [settings])
  const hostOptions = useMemo(
    () =>
      buildSidebarHostOptions({
        repos: [
          ...repos,
          ...workspaces.map((workspace) => ({
            executionHostId: getPaletteWorktreeExecutionHostId(workspace)
          }))
        ],
        sshTargetLabels,
        sshConnectionStates,
        settings,
        runtimeEnvironments,
        runtimeStatusByEnvironmentId,
        hostLabelOverrides
      }),
    [
      repos,
      workspaces,
      sshTargetLabels,
      sshConnectionStates,
      settings,
      runtimeEnvironments,
      runtimeStatusByEnvironmentId,
      hostLabelOverrides
    ]
  )
  const canCreateWorktree = repos.length > 0
  const defaultHostId = useMemo(() => getSettingsFocusedExecutionHostId(settings), [settings])
  const groupingSettings = getProjectGroupingSettings(settings)
  const listed = listedPaletteRepos(repos)
  const catalog = useMemo(
    () =>
      buildPaletteProjectCatalog(repos, listed, { projects, projectHostSetups, groupingSettings }),
    [repos, projects, projectHostSetups, groupingSettings, listed]
  )
  const picker = useMemo(
    () => resolvePaletteSelection(filterSelection, catalog),
    [catalog, filterSelection]
  )
  const filterModel = useMemo(
    () =>
      buildPaletteFilterModel({
        repos,
        worktrees: workspaces,
        hostOptions,
        catalog,
        projectGroups,
        defaultHostId
      }),
    [repos, workspaces, hostOptions, catalog, projectGroups, defaultHostId]
  )
  const repoIds = useShallow((ids: readonly string[] | null) => ids)(picker.repoIds)
  const filter = useMemo(
    () => ({ hostIds: filterSelection.hostIds, repoIds }),
    [filterSelection.hostIds, repoIds]
  )
  const localHidden = isLocalRuntimeDisabled(settings)
  // Keep user-visible filter chips empty when Jump opens, while still excluding hidden local hosts.
  const scopeFilter = useMemo(
    () =>
      localHidden && filter.hostIds.length === 0
        ? { ...filter, hostIds: hostIdsWithoutLocal(hostOptions, repos) }
        : filter,
    [filter, hostOptions, localHidden, repos]
  )
  const filterActive = isPaletteFilterActive(filter)
  const hostFilterActive = filter.hostIds.length > 0
  const filterPredicate = useMemo(
    () => buildPaletteFilterPredicate(scopeFilter, filterModel),
    [scopeFilter, filterModel]
  )
  const settingsFilterIndex = useMemo(
    () => buildPaletteSettingsFilterIndex({ repos, projectHostSetups, defaultHostId }),
    [defaultHostId, projectHostSetups, repos]
  )
  // Why a joined key: host options rebuild on every workspace activity stamp, which must not
  // re-filter and re-rank Settings. Host ids hold no line breaks.
  const settingsHostIdsKey = expandPaletteFilterHostIds(
    scopeFilter.hostIds,
    filterModel.equivalentHostIdsById
  ).join('\n')
  const matchesProjectSettingsRepoId = useMemo(
    () =>
      buildPaletteSettingsFilterPredicate(
        {
          hostIds: settingsHostIdsKey ? settingsHostIdsKey.split('\n') : [],
          repoIds: filter.repoIds
        },
        settingsFilterIndex
      ),
    [filter.repoIds, settingsFilterIndex, settingsHostIdsKey]
  )
  const groupHostIdByGroupId = useMemo(
    () =>
      new Map(
        projectGroups.map((group) => [
          group.id,
          getProjectGroupExecutionHostIdForRows(group, defaultHostId)
        ])
      ),
    [defaultHostId, projectGroups]
  )

  return {
    repoMap: catalog.repoById,
    repoByHostIdentity,
    hostOptions,
    canCreateWorktree,
    defaultHostId,
    filterModel,
    picker,
    filter,
    filterActive,
    hostFilterActive,
    filterPredicate,
    matchesProjectSettingsRepoId,
    groupHostIdByGroupId
  }
}

export type WorktreeJumpPaletteFilter = ReturnType<typeof useWorktreeJumpPaletteFilter>
