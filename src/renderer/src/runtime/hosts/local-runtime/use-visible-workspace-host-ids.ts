import type { VisibleWorkspaceHostIds } from '#shared/ui-chrome/ui-chrome-types'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { selectVisibleWorkspaceHostIds } from './visible-workspace-host-ids'

/** The hosts the workspace lists show, without this computer while it is turned off as a host. */
export const useVisibleWorkspaceHostIds = (): VisibleWorkspaceHostIds =>
  useAppStoreFields(
    [
      'settings',
      'repos',
      'sshTargetLabels',
      'runtimeEnvironments',
      'visibleWorkspaceHostIds',
      'workspaceHostScope'
    ],
    selectVisibleWorkspaceHostIds
  )
