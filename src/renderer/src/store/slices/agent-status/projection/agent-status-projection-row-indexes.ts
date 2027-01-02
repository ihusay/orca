import type { AgentStatusProjectionState } from './agent-status-projection-state'

/** Files `key` under `owner` in a reverse index, or nowhere. */
export function moveKey(
  index: Map<string, Set<string>>,
  key: string,
  previousOwner: string | undefined,
  owner: string | undefined
): void {
  if (previousOwner && previousOwner !== owner) {
    const keys = index.get(previousOwner)
    keys?.delete(key)
    if (!keys?.size) {
      index.delete(previousOwner)
    }
  }
  if (owner) {
    const keys = index.get(owner)
    if (keys) {
      keys.add(key)
    } else {
      index.set(owner, new Set([key]))
    }
  }
}

export function noteRowChange(
  data: AgentStatusProjectionState,
  worktreeId: string,
  rowKey: string
): void {
  data.getBucket(worktreeId).revision = ++data.nextRowRevision
  data.touchedWorktrees.add(worktreeId)
  data.notices.add(`row\0${rowKey}`)
  data.notices.add(`list\0${worktreeId}`)
}
