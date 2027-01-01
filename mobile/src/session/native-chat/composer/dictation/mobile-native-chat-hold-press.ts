// Longer than a tap, shorter than the system's own long press.
export const HOLD_TO_TALK_DELAY_MS = 300
// A hold this brief holds no words, only a slip of the finger.
export const HOLD_TO_TALK_MIN_MS = 500
// A finger that travels this far first is swiping or scrolling.
const MOVE_SLOP = 10
const CANCEL_RISE = 60
// Coming back takes a little more than leaving, so a finger on the line does not flicker.
const CANCEL_RETURN = 45

/** What letting go does: send, or drop the words once the finger has slid up. */
export type HoldAim = 'send' | 'cancel'

export type HoldPoint = { pageX: number; pageY: number }

/** A finger on the pill: waiting to become a hold, then talking until it lifts. */
export type HoldPress = {
  readonly start: HoldPoint
  readonly talkingSince: number | null
  readonly aim: HoldAim
}

/** Null when the finger moved off before the hold began, so it is no press of ours. */
export function movedHoldPress(press: HoldPress, point: HoldPoint): HoldPress | null {
  const rise = press.start.pageY - point.pageY
  if (press.talkingSince === null) {
    return Math.hypot(point.pageX - press.start.pageX, rise) > MOVE_SLOP ? null : press
  }
  const aim = rise > (press.aim === 'send' ? CANCEL_RISE : CANCEL_RETURN) ? 'cancel' : 'send'
  return aim === press.aim ? press : { ...press, aim }
}

export type HoldRelease = HoldAim | 'tap' | 'short'

export function releasedHoldPress(press: HoldPress, now: number): HoldRelease {
  if (press.talkingSince === null) {
    return 'tap'
  }
  if (press.aim === 'cancel') {
    return 'cancel'
  }
  return now - press.talkingSince < HOLD_TO_TALK_MIN_MS ? 'short' : 'send'
}
