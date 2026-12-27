// A paired web page draws its server's layout like a desktop does, but with no desktop main in between:
// it subscribes to the server itself, keeps no stored copy of the server's partition, and has one server.

import {
  isWebControlConnected,
  noteWebLayoutStreamLost,
  onWebControlConnected
} from '@/web/runtime/client/web-control-connection-ref'
import type { AppState } from '@/store/types'
import {
  allSplitRatios,
  withGroupSplitRatios
} from '#shared/workspace-layout/tab-groups/split-ratio-intents'
import { redrawLayoutFrames } from '../frames/layout-frame-position'
import type { RuntimeLayoutStreamStatus } from '../frames/runtime-layout-client'
import type { createPureClientFreezeController } from './pure-client-freeze-controller'
import { provideServerPlacementBlock } from './server-layout-apply-routes'
import { redrawRelistedWorkspaces } from './relisted-server-workspaces'

/** The desktop's stored-partition bookkeeping, of which a web page needs only the redraw of relisted workspaces. */
export function createWebPartitionController(
  environmentId: string
): ReturnType<typeof createPureClientFreezeController> {
  const redrawRelisted = redrawRelistedWorkspaces(environmentId, () => Promise.resolve(true))
  return {
    settle: () => {},
    onStoreChange: redrawRelisted,
    onFrameDrawn: () => {},
    unfreeze: () => {},
    close: () => {}
  }
}

type WebServerConnection = {
  noteStatus: (status: RuntimeLayoutStreamStatus) => void
  /** Until the page shows the server's current layout, moves in its workspaces are refused and drawn back. */
  blockPlacement: (draws: (key: string) => boolean, redraw: (key: string) => void) => void
  close: () => void
}

/** `onStreamBack` runs just before the first snapshot after a loss shows. Follows the page's two connections to its server, and catches up once they are back. */
export function followWebServerConnection(
  environmentId: string,
  onConnected: () => void,
  onStreamBack: () => void,
  hasSnapshot: () => boolean
): WebServerConnection {
  let streamLive = false
  let streamLost = false
  let stopBlock = (): void => {}
  const stopControl = onWebControlConnected(() => {
    if (!streamLive) {
      // The layout stream has its own socket and may still be waiting out a retry.
      redrawLayoutFrames(environmentId)
    }
    onConnected()
  })
  return {
    noteStatus: ({ state }) => {
      if (streamLive && state !== 'live') {
        noteWebLayoutStreamLost()
      }
      streamLive = state === 'live'
      if (streamLive && streamLost) {
        onStreamBack()
      }
      streamLost = state === 'lost' || (streamLost && !streamLive)
    },
    blockPlacement: (draws, redraw) => {
      stopBlock = provideServerPlacementBlock(environmentId, (key) =>
        draws(key) && !(hasSnapshot() && streamLive && isWebControlConnected())
          ? { redraw: () => redraw(key) }
          : null
      )
    },
    close: () => {
      stopBlock()
      stopControl()
    }
  }
}

/** Split widths are each window's own: a split that is still the same one keeps the width it has here. */
export function keepOwnSplitWidths(
  state: Pick<AppState, 'layoutByWorktree'>,
  patch: Partial<AppState>
): Partial<AppState> {
  if (!patch.layoutByWorktree) {
    return patch
  }
  const layoutByWorktree = { ...patch.layoutByWorktree }
  for (const [key, layout] of Object.entries(patch.layoutByWorktree)) {
    const shown = state.layoutByWorktree[key]
    if (!layout || !shown || shown === layout) {
      continue
    }
    const own = new Map(
      allSplitRatios(shown).map(({ split, ratio }) => [JSON.stringify(split), ratio])
    )
    const kept = allSplitRatios(layout).flatMap((intent) => {
      const ratio = own.get(JSON.stringify(intent.split))
      return ratio === undefined || ratio === intent.ratio ? [] : [{ ...intent, ratio }]
    })
    layoutByWorktree[key] = (kept.length > 0 && withGroupSplitRatios(layout, kept)) || layout
  }
  return { ...patch, layoutByWorktree }
}
