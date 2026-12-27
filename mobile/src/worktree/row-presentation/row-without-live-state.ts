import type { Worktree } from '../workspace-list/workspace-list-types'

/** The row of a computer that isn't answering: its sessions stay listed, but claim no state and no unread. */
export function rowWithoutLiveState(row: Worktree): Worktree {
  return {
    ...row,
    unread: false,
    agents: row.agents?.map((agent) => {
      const listed = agent.activity?.listed === true ? agent.activity : undefined
      return {
        ...agent,
        mainAgent: undefined,
        programStatus: undefined,
        // Only running sub-agents are listed, and nothing says these still run.
        children: undefined,
        subagents: undefined,
        activity: {
          listed: true,
          status: 'idle',
          unread: false,
          clearable: false,
          sortAt: listed?.sortAt ?? agent.updatedAt,
          title: listed?.title ?? ''
        }
      }
    })
  }
}
