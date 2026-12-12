import { resolve } from 'node:path'
import type { RuntimeStore } from '../../runtime/construction/runtime-store-contract'
import { extractUncShareHost } from '#shared/file-access/unc-host'
import { isRegisteredWorktreePath } from '../../workspaces/authorized-roots/registered-worktree-roots-cache'
import { isDescendantOrEqualExact } from '../local-file-io/filesystem-path-containment'
import { isWindowsReservedDeviceName } from '../windows-entry-name'
import { isDeviceNamespacePath, isNetworkSharePath } from './automatic-load-path-text'
import { isApprovedUncHost } from './unc-host-approval'

/** Devices and unapproved shares stay refused even when a project link leads there. */
function isRefusedLinkTarget(realTarget: string, store: RuntimeStore): boolean {
  if (
    isDeviceNamespacePath(realTarget) ||
    realTarget.split(/[\\/]/).some(isWindowsReservedDeviceName)
  ) {
    return true
  }
  if (!isNetworkSharePath(realTarget)) {
    return false
  }
  const host = extractUncShareHost(realTarget)
  return !host || !isApprovedUncHost(host, store.getSettings().allowedUncHosts)
}

type ProjectSymlinkRoots = {
  exactRoots: readonly string[]
  getProjectRoots: () => Promise<readonly string[]>
}

/**
 * ihusay fork: a path spelled inside a project (repo, worktree folder or folder workspace) may
 * resolve through a link in that project to a target outside every root, e.g. a linked skills
 * folder. Caller-only roots never qualify: chat scratch folders are written by agents, and a
 * floating workspace's swapped root link must keep dropping out.
 */
export async function mayFollowProjectSymlink(
  logicalPath: string,
  realTarget: string,
  store: RuntimeStore,
  roots: ProjectSymlinkRoots
): Promise<boolean> {
  if (roots.exactRoots.some((root) => isDescendantOrEqualExact(logicalPath, resolve(root)))) {
    return false
  }
  if (isRefusedLinkTarget(realTarget, store)) {
    return false
  }
  return (
    (await roots.getProjectRoots()).some((root) =>
      isDescendantOrEqualExact(logicalPath, resolve(root))
    ) || isRegisteredWorktreePath(logicalPath, store)
  )
}
