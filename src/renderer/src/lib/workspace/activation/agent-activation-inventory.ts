/** Whether this window can list agent sessions to decide what activation wakes. */
export const canInspectAgentActivationInventory = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.api?.runtime?.call === 'function' &&
  typeof window.api?.pty?.listSessions === 'function'
