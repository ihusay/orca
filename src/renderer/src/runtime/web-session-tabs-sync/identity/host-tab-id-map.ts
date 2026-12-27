// Leaf: the store reads which host tab a local tab mirrors without importing the sync.
export const hostSessionTabIdByLocalKey = new Map<string, string>()

export type LocalSessionTabAddress = { environmentId: string; worktreeId: string; tabId: string }

export function hostSessionTabMappingKey(args: LocalSessionTabAddress): string {
  return `${args.environmentId}:${args.worktreeId}:${args.tabId}`
}

/** The host tab the last applied list mapped this local tab to. */
export function mappedHostSessionTabId(args: LocalSessionTabAddress): string | undefined {
  return hostSessionTabIdByLocalKey.get(hostSessionTabMappingKey(args))
}
