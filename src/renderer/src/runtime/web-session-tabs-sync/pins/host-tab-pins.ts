// A pin made here goes to its host in order, the latest one winning. While it is on its way this
// window's pin stands; one read begun after it ended then decides.
import { getRuntimeEnvironmentConnectionGeneration } from '@/store/slices/runtime-status/runtime-status-connection-generation'
import {
  isWebTerminalSurfaceTabId,
  toHostSessionTabId
} from '#shared/workspace-layout/terminal-surface-id'
import { errorMessage } from '#shared/errors/error-message'
import { mappedHostSessionTabId } from '../identity/host-tab-id-map'

type HostTabAddress = { environmentId: string; worktreeId: string; hostTabId: string }

type PinWrite = {
  connectionGeneration: number
  done: Promise<void>
  /** The host's newest known pin, shared by the writes queued on it: what to draw when the deciding
   *  read fails. */
  host: { listed?: boolean }
}

const writes = new Map<string, PinWrite>()
const environmentsListingPins = new Set<string>()

const writeKey = (tab: HostTabAddress): string =>
  JSON.stringify([tab.environmentId, tab.worktreeId, tab.hostTabId])

const onConnectionOf = (tab: HostTabAddress, write: PinWrite): boolean =>
  getRuntimeEnvironmentConnectionGeneration(tab.environmentId) === write.connectionGeneration

/** The pin to draw for a mirrored tab. An older host lists none of its own: `fallback` stands. */
export function mirroredTabPin(
  tab: HostTabAddress,
  hostPinned: boolean | undefined,
  drawn: boolean | undefined,
  fallback: boolean
): boolean {
  if (hostPinned === undefined) {
    environmentsListingPins.delete(tab.environmentId)
    return fallback
  }
  environmentsListingPins.add(tab.environmentId)
  const write = writes.get(writeKey(tab))
  // A write from before a reconnect no longer holds back what the host says now.
  if (!write || drawn === undefined || !onConnectionOf(tab, write)) {
    return hostPinned
  }
  write.host.listed = hostPinned
  return drawn
}

/** The host tab a local tab's pin belongs to; null for a tab its host does not have. */
export function hostTabForPin(args: {
  environmentId: string
  worktreeId: string
  tabId: string
  isChat: boolean
}): HostTabAddress | null {
  const { environmentId, worktreeId, tabId } = args
  const mapped = mappedHostSessionTabId({ environmentId, worktreeId, tabId })
  if (args.isChat) {
    // An older host lists no chat pins back, so there a chat's pin stays this window's.
    return mapped && environmentsListingPins.has(environmentId)
      ? { environmentId, worktreeId, hostTabId: mapped }
      : null
  }
  const hostTabId = mapped ?? (isWebTerminalSurfaceTabId(tabId) ? toHostSessionTabId(tabId) : tabId)
  return { environmentId, worktreeId, hostTabId }
}

/** Sends one pin over `was`, the one drawn before it; `draw` shows the host's when no later list will. */
export function sendHostTabPin(
  tab: HostTabAddress,
  isPinned: boolean,
  was: boolean,
  draw: (isPinned: boolean) => void
): void {
  const key = writeKey(tab)
  const queued = writes.get(key)
  // One from before a reconnect knows nothing of the host now, and may never end.
  const previous = queued && onConnectionOf(tab, queued) ? queued : undefined
  const write: PinWrite = {
    connectionGeneration: getRuntimeEnvironmentConnectionGeneration(tab.environmentId),
    done: Promise.resolve(),
    // With no write out, what was drawn is what the host listed; an older host lists none.
    host: previous?.host ?? {
      listed: environmentsListingPins.has(tab.environmentId) ? was : undefined
    }
  }
  writes.set(key, write)
  write.done = (previous?.done ?? Promise.resolve())
    .then(() => runPinWrite(tab, isPinned, write, () => writes.get(key) === write))
    .catch((error: unknown) => {
      console.warn('[web-runtime-session] failed to pin tab:', errorMessage(error))
    })
    .then(() => {
      if (writes.get(key) !== write) {
        return
      }
      writes.delete(key)
      if (write.host.listed !== undefined && onConnectionOf(tab, write)) {
        draw(write.host.listed)
      }
    })
}

async function runPinWrite(
  tab: HostTabAddress,
  isPinned: boolean,
  write: PinWrite,
  isLatest: () => boolean
): Promise<void> {
  const { requestHostTabPin, readHostTabPins } = await import('./host-tab-pin-requests')
  if (!isLatest() || !onConnectionOf(tab, write)) {
    return
  }
  if ((await requestHostTabPin(tab, isPinned)) && write.host.listed !== undefined) {
    write.host.listed = isPinned
  }
  if (!isLatest() || !onConnectionOf(tab, write)) {
    return
  }
  await readHostTabPins(tab, {
    isCurrent: isLatest,
    beforeApply: () => writes.delete(writeKey(tab))
  })
}
