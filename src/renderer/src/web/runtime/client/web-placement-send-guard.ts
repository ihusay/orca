// A tab move waits in the call queue; what it was meant for can be gone by the time it leaves.

import { RuntimeConnectionChangedBeforeSendError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { worktreeIdFromRuntimeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { isFrameDrawnServerWorkspace } from '@/runtime/web-session-tabs-sync/frame-drawn/frame-drawn-server-workspace-set'
import { placesLayout } from '#shared/workspace-layout/layout-placement-commands'
import { isWebControlConnected, webLayoutLosses } from './web-control-connection-ref'
import { RUNTIME_CONNECTION_CHANGED_MESSAGE } from './web-runtime-request-registry'

const refuse = (): never => {
  throw new RuntimeConnectionChangedBeforeSendError(RUNTIME_CONNECTION_CHANGED_MESSAGE)
}

function mirrorMoveWorkspace(method: string, params: unknown): string | null {
  return method === 'session.tabs.move' &&
    typeof params === 'object' &&
    params !== null &&
    'worktree' in params &&
    typeof params.worktree === 'string'
    ? worktreeIdFromRuntimeSelector(params.worktree)
    : null
}

/** Run now and again right before the send; throws when the move must not go. */
export function webPlacementSendGuard(
  environmentId: string,
  method: string,
  params: unknown
): (() => void) | undefined {
  if (method === 'layout.apply' && placesLayout(params)) {
    // Sent after a reconnect, a drag would land in a layout the user has not seen.
    const losses = webLayoutLosses()
    return () => {
      if (!isWebControlConnected() || webLayoutLosses() !== losses) {
        refuse()
      }
    }
  }
  const worktreeId = mirrorMoveWorkspace(method, params)
  // Layout frames took the workspace over meanwhile: moves go by layout.apply there.
  return worktreeId === null
    ? undefined
    : () => {
        if (isFrameDrawnServerWorkspace(environmentId, worktreeId)) {
          refuse()
        }
      }
}
