import { describe, expect, it } from 'vitest'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { hostIdsWithoutLocal, selectVisibleWorkspaceHostIds } from './visible-workspace-host-ids'

type Input = Parameters<typeof selectVisibleWorkspaceHostIds>[0]

const input = (localRuntimeDisabled: boolean, over: Partial<Input> = {}): Input => ({
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the host list reads only this setting.
  settings: { localRuntimeDisabled } as GlobalSettings,
  repos: [],
  sshTargetLabels: new Map(),
  runtimeEnvironments: [],
  visibleWorkspaceHostIds: null,
  workspaceHostScope: 'all',
  ...over
})

describe('the hosts listed once this computer is off', () => {
  it('leaves the saved list alone while this computer is a host', () => {
    expect(selectVisibleWorkspaceHostIds(input(false))).toBeNull()
  })

  it('never falls back to every host when no other host is known', () => {
    const ids = selectVisibleWorkspaceHostIds(input(true))
    expect(ids).toHaveLength(1)
    expect(ids).not.toContain('local')
  })

  it("keeps a VM's own SSH host, which only its project names", () => {
    expect(
      hostIdsWithoutLocal(
        [{ id: 'local' }, { id: 'runtime:server' }],
        [{ connectionId: 'vm-owned-target' }, { connectionId: null }]
      )
    ).toEqual(['runtime:server', 'ssh:vm-owned-target'])
  })
})
