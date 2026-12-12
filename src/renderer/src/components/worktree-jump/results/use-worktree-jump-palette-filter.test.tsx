// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { AppState } from '@/store/types'
import type { PublicKnownRuntimeEnvironment } from '../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { makeRepo, makeWorktree } from '../worktree-jump-palette-test-fixtures'
import { useWorktreeJumpPaletteFilter } from './use-worktree-jump-palette-filter'

it('hides local workspaces and project settings in Jump when localRuntimeDisabled is on without adding filter chips', () => {
  const localRepo = makeRepo()
  const remoteRepo = {
    ...makeRepo(),
    id: 'repo-remote',
    path: '/srv/repo-remote',
    displayName: 'Remote Repo',
    executionHostId: 'runtime:remote' as const
  }
  const localWorktree = makeWorktree('repo-1::/tmp/local', 'Local WS', { repoId: localRepo.id })
  const remoteWorktree = makeWorktree('repo-remote::/srv/wt', 'Remote WS', {
    repoId: remoteRepo.id,
    hostId: 'runtime:remote'
  })
  const remoteEnvironment: PublicKnownRuntimeEnvironment = {
    id: 'remote',
    name: 'Remote Server',
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: null,
    runtimeId: 'rt-remote',
    preferredEndpointId: 'ep-1',
    endpoints: []
  }
  const baseInput = {
    repos: [localRepo, remoteRepo],
    sshTargetLabels: new Map(),
    sshConnectionStates: new Map(),
    runtimeEnvironments: [remoteEnvironment],
    runtimeStatusByEnvironmentId: new Map(),
    workspaces: [localWorktree, remoteWorktree],
    projects: [],
    projectHostSetups: [],
    projectGroups: [],
    filterSelection: { hostIds: [], repoIds: [] }
  }

  const disabled = renderHook(() =>
    useWorktreeJumpPaletteFilter({
      ...baseInput,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: hook only reads localRuntimeDisabled and grouping/label overrides.
      settings: { localRuntimeDisabled: true } as AppState['settings']
    })
  )
  expect(disabled.result.current.filterActive).toBe(false)
  expect(disabled.result.current.hostFilterActive).toBe(false)
  expect(disabled.result.current.filterPredicate?.matchesWorktree(localWorktree)).toBe(false)
  expect(disabled.result.current.filterPredicate?.matchesWorktree(remoteWorktree)).toBe(true)
  expect(disabled.result.current.filterPredicate?.matchesGroupHostId('local')).toBe(false)
  expect(disabled.result.current.filterPredicate?.matchesGroupHostId('runtime:remote')).toBe(true)
  expect(disabled.result.current.matchesProjectSettingsRepoId?.(localRepo.id)).toBe(false)
  expect(disabled.result.current.matchesProjectSettingsRepoId?.(remoteRepo.id)).toBe(true)

  const enabled = renderHook(() =>
    useWorktreeJumpPaletteFilter({
      ...baseInput,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: hook only reads localRuntimeDisabled and grouping/label overrides.
      settings: { localRuntimeDisabled: false } as AppState['settings']
    })
  )
  expect(enabled.result.current.filterPredicate).toBeNull()
})
