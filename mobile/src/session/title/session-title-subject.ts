import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'

/** The session a title write is for, from any list that shows it. */
export type SessionTitleSubject = Readonly<{
  hostId: string | undefined
  /** The server that runs its workspace, when the paired computer relays it. */
  executionHost: ExecutionHostId | undefined
  worktreeId: string
  agent: RuntimeWorktreeAgentRow
}>
