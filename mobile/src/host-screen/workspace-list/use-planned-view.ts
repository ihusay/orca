import { useMemo, useState } from 'react'
import { areStructurallyEqual } from '../../worktree/catalog/structural-equality'
import { isSessionsOpenKey } from '../../worktree/row-presentation/simple-session-row-state'
import type { HostScreenState } from '../use-host-screen-state'

/** The view as the list is planned from: opening a workspace's sessions leaves it as it was. */
export function usePlannedView(view: HostScreenState['view']): HostScreenState['view'] {
  const next = useMemo(
    () => ({ ...view, collapsedGroups: view.collapsedGroups.filter((k) => !isSessionsOpenKey(k)) }),
    [view]
  )
  const [kept, setKept] = useState(next)
  if (kept === next || areStructurallyEqual(kept, next)) {
    return kept
  }
  setKept(next)
  return next
}
