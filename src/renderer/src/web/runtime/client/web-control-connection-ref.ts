// The paired web page's own control connection, readable without booting the web runtime.

let connected = false
/** Grows each time the page may have fallen behind the server's layout. */
let layoutLosses = 0
const listeners = new Set<() => void>()

export function noteWebControlConnection(isConnected: boolean): void {
  if (connected === isConnected) {
    return
  }
  connected = isConnected
  if (!connected) {
    layoutLosses += 1
  } else {
    for (const listener of listeners) {
      listener()
    }
  }
}

/** The layout stream has its own socket: it can drop alone. */
export function noteWebLayoutStreamLost(): void {
  layoutLosses += 1
}

/** Compared before and after a wait: a change means the user acted on a layout that may be old. */
export function webLayoutLosses(): number {
  return layoutLosses
}

export function isWebControlConnected(): boolean {
  return connected
}

/** Calls back each time the control connection comes up again. */
export function onWebControlConnected(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
