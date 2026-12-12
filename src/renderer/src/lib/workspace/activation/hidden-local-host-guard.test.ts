import { toast } from 'sonner'
import { afterEach, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { refuseHiddenLocalWorkspace, reportHiddenLocalRefusal } from './hidden-local-host-guard'

afterEach(() => vi.restoreAllMocks())

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the guard reads only this setting.
const state = { settings: { localRuntimeDisabled: true } as GlobalSettings }

it('opens other hosts, and says why a hidden workspace the person asked for stays closed', () => {
  const info = vi.spyOn(toast, 'info').mockReturnValue('')

  expect(refuseHiddenLocalWorkspace(state, 'runtime:server', 'user-open')).toBeNull()
  expect(refuseHiddenLocalWorkspace(state, 'local', 'user-open')).toMatchObject({
    refused: { reason: 'host-hidden', failureNotified: true }
  })
  expect(info).toHaveBeenCalledTimes(1)
})

it('stays quiet for a restore, and speaks once a notification or the CLI reports it', () => {
  const info = vi.spyOn(toast, 'info').mockReturnValue('')

  const outcome = refuseHiddenLocalWorkspace(state, 'local', undefined)
  expect(info).not.toHaveBeenCalled()
  reportHiddenLocalRefusal(outcome!)
  expect(info).toHaveBeenCalledTimes(1)
})
