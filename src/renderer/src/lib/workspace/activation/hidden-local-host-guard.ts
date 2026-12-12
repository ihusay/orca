// A workspace on this computer stays closed while the user has turned it off as a host.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { isLocalRuntimeDisabled } from '#shared/execution-host/local-runtime-setting'
import type { AppState } from '@/store/types'
import type { WorkspaceActivationOutcome } from './worktree-activation-outcome'
import type { Worktree } from '#shared/worktree/types'
import type { FolderWorkspace } from '#shared/folder-workspaces/folder-workspace-types'
import { isWorktreeRetiredByRemoval } from '#shared/worktree/removal/removal-visibility'
import { getFolderWorkspaceHostId } from '#shared/folder-workspaces/folder-workspace-host-id'
import { getExecutionHostIdForWorktree } from '../ownership/worktree-runtime-owner'

/** The refusal to return instead of opening, or null when the workspace may open. */
export function refuseHiddenLocalWorkspace(
  state: Pick<AppState, 'settings'>,
  hostId: ExecutionHostId,
  navigationIntent: 'user-open' | undefined
): WorkspaceActivationOutcome | null {
  if (hostId !== LOCAL_EXECUTION_HOST_ID || !isLocalRuntimeDisabled(state.settings)) {
    return null
  }
  // A click, a file link or a list row counts as the person's own; restoring a window does not.
  if (navigationIntent !== 'user-open' && navigator.userActivation?.isActive !== true) {
    return { refused: { reason: 'host-hidden', failureNotified: false } }
  }
  notifyHiddenLocalWorkspace()
  return { refused: { reason: 'host-hidden', failureNotified: true } }
}

function notifyHiddenLocalWorkspace(): void {
  toast.info(
    translate(
      'settings.localRuntime.workspaceHidden',
      'This workspace is on this computer, which is turned off as a host. Turn it back on in Settings › Remote Orca Servers to open it.'
    ),
    { id: 'hidden-local-workspace' }
  )
}

/** For a click made outside this window: a system notification, or `orca` in a terminal. */
export function reportHiddenLocalRefusal(outcome: WorkspaceActivationOutcome): void {
  if (
    'refused' in outcome &&
    outcome.refused.reason === 'host-hidden' &&
    !outcome.refused.failureNotified
  ) {
    notifyHiddenLocalWorkspace()
  }
}

const MISSING: WorkspaceActivationOutcome = {
  refused: { reason: 'workspace-missing', failureNotified: false }
}

type GuardOptions = { executionHostId?: ExecutionHostId; navigationIntent?: 'user-open' }

/** Why a worktree can't open: gone, retired by removal, or on this computer while it is hidden. */
export function refuseWorktreeActivation(
  state: AppState,
  worktreeId: string,
  worktree: Worktree | null | undefined,
  opts: GuardOptions | undefined
): WorkspaceActivationOutcome | null {
  if (!worktree || isWorktreeRetiredByRemoval(worktree)) {
    return MISSING
  }
  const hostId = opts?.executionHostId ?? getExecutionHostIdForWorktree(state, worktreeId)
  return refuseHiddenLocalWorkspace(state, hostId, opts?.navigationIntent)
}

/** Why a folder workspace can't open: gone, or on this computer while it is hidden. */
export function refuseFolderActivation(
  state: AppState,
  folderWorkspace: FolderWorkspace | undefined,
  opts: GuardOptions | undefined
): WorkspaceActivationOutcome | null {
  if (!folderWorkspace) {
    return MISSING
  }
  const hostId =
    opts?.executionHostId ?? getFolderWorkspaceHostId(folderWorkspace, state.projectGroups)
  return refuseHiddenLocalWorkspace(state, hostId, opts?.navigationIntent)
}
