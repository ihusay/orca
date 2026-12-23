import {
  clampUsedPercent,
  getDisplayedUsagePercentage,
  getUsageHealthTone,
  type UsagePercentageDisplay
} from '#shared/agent-usage/display/usage-percentage-display'

type UsageFillTone = 'plain' | 'healthy' | 'warning' | 'spent'

/** Used % at which the status bar adds a pool's reset countdown and keeps a chip when space is tight. */
export const USAGE_PROMINENT_PERCENT = 80

const BAR_CLASS: Record<UsageFillTone, string> = {
  plain: 'bg-muted-foreground/40',
  healthy: 'bg-emerald-600 dark:bg-emerald-500',
  // Why 600 in light: yellow-500 barely separates from the light track.
  warning: 'bg-yellow-600 dark:bg-yellow-500',
  spent: 'bg-red-500'
}

/** Empty track for surfaces whose own background matches or nears `bg-muted`. */
export const STRONG_USAGE_TRACK_CLASS = 'bg-foreground/10'

/**
 * 'health' colors the fill green/yellow/red by consumption;
 * 'alert' does the same but stays grey while healthy, for the usage roster and status bar;
 * 'plain' keeps it grey, for windows a spent limit blocks.
 */
export type UsageBarTone = 'health' | 'alert' | 'plain'

/** Rounded like the label, so a bar turns red exactly when its number reads 100%. */
export function isUsageSpent(usedPercent: number): boolean {
  return clampUsedPercent(usedPercent) >= 100
}

/** A blocked window is grey and dimmed, unless it is itself spent where spent limits fill their bar. */
export function isUsageDimmed(
  usedPercent: number,
  blocked: boolean,
  fullWhenSpent: boolean
): boolean {
  return blocked && !(fullWhenSpent && isUsageSpent(usedPercent))
}

/** A bar's color and width in %; null when the provider sent no number. */
export function usageFill(
  usedPercent: number,
  display: UsagePercentageDisplay,
  tone: UsageBarTone = 'health',
  /** An empty bar in Left would hide the one limit that matters. */
  fullWhenSpent = false
): { tone: UsageFillTone; width: number; className: string } | null {
  if (!Number.isFinite(usedPercent)) {
    return null
  }
  const width = getDisplayedUsagePercentage(usedPercent, display)
  if (tone === 'plain') {
    return { tone: 'plain', width, className: BAR_CLASS.plain }
  }
  if (isUsageSpent(usedPercent)) {
    return { tone: 'spent', width: fullWhenSpent ? 100 : width, className: BAR_CLASS.spent }
  }
  const health = getUsageHealthTone(usedPercent)
  const fillTone: UsageFillTone =
    health === 'urgent'
      ? 'spent'
      : health === 'warning'
        ? 'warning'
        : tone === 'alert'
          ? 'plain'
          : 'healthy'
  return { tone: fillTone, width, className: BAR_CLASS[fillTone] }
}
