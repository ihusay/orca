import { clampUsedPercent } from '../../../../../shared/agent-usage/display/usage-percentage-display'

/** Used % at which usage turns yellow (40% or less left). Color only. */
export const USAGE_WARNING_PERCENT = 60
/** Used % at which usage turns red (20% or less left). Color only. */
export const USAGE_URGENT_PERCENT = 80

/** Used % at which the status bar adds a pool's reset countdown and keeps a chip when space is tight. */
export const USAGE_PROMINENT_PERCENT = 80
/** Used % at which summaries flag a second, nearly spent window. */
export const USAGE_NEARLY_SPENT_PERCENT = 90

export type UsageHealthTone = 'healthy' | 'warning' | 'urgent'

/** Tone always follows consumption, whichever percentage the user chose to display. */
export function getUsageHealthTone(usedPercent: number): UsageHealthTone {
  const used = clampUsedPercent(usedPercent)
  if (used >= USAGE_URGENT_PERCENT) {
    return 'urgent'
  }
  if (used >= USAGE_WARNING_PERCENT) {
    return 'warning'
  }
  return 'healthy'
}

const BAR_CLASS: Record<UsageHealthTone, string> = {
  healthy: 'bg-emerald-600 dark:bg-emerald-500',
  // Why 600 in light: yellow-500 barely separates from the light track.
  warning: 'bg-yellow-600 dark:bg-yellow-500',
  urgent: 'bg-red-500'
}

/** Grey fill for windows a spent limit blocks, and for healthy usage in at-a-glance bars. */
export const PLAIN_USAGE_BAR_CLASS = 'bg-muted-foreground/40'

/** Empty track for surfaces whose own background matches or nears `bg-muted`. */
export const STRONG_USAGE_TRACK_CLASS = 'bg-foreground/10'

/**
 * 'health' colors the fill green/yellow/red by consumption;
 * 'alert' does the same but stays grey while healthy, for the usage roster and status bar;
 * 'plain' keeps it grey, for windows a spent limit blocks.
 */
export type UsageBarTone = 'health' | 'alert' | 'plain'

export function usageBarClass(usedPercent: number, tone: UsageBarTone = 'health'): string {
  const health = getUsageHealthTone(usedPercent)
  if (tone === 'plain' || (tone === 'alert' && health === 'healthy')) {
    return PLAIN_USAGE_BAR_CLASS
  }
  return BAR_CLASS[health]
}
