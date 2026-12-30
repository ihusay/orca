const RECENT_MS = 24 * 60 * 60 * 1000

/** A finish under a day old: once read its mark stays green, then turns grey as its age turns from hours to "1d". */
export function finishedRecently(at: number | null, now: number): boolean {
  return at !== null && at > 0 && now - at < RECENT_MS
}
