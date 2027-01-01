import { expect, it } from 'vitest'
import {
  movedHoldPress as moved,
  releasedHoldPress,
  type HoldPress
} from './mobile-native-chat-hold-press'

const at = (pageX: number, pageY: number) => ({ pageX, pageY })
const move = (press: HoldPress, x: number, y: number) => moved(press, at(x, y))
const waiting: HoldPress = { start: at(100, 500), talkingSince: null, aim: 'send' }
const talking: HoldPress = { ...waiting, talkingSince: 1000 }

it('taps when lifted early and gives up once the finger swipes', () => {
  expect(releasedHoldPress(waiting, 1000)).toBe('tap')
  expect(move(waiting, 104, 503)).toBe(waiting)
  expect(move(waiting, 120, 500)).toBeNull()
})

it('sends what was said, unless it was too brief', () => {
  expect(releasedHoldPress(talking, 1200)).toBe('short')
  expect(releasedHoldPress(talking, 3000)).toBe('send')
  // Only the way up changes what letting go does.
  expect(move(talking, 300, 560)).toBe(talking)
})

it('cancels once slid up, and sends again once the finger comes back', () => {
  const up = move(talking, 100, 420)!
  expect(releasedHoldPress(up, 3000)).toBe('cancel')
  expect(move(up, 100, 448)).toBe(up)
  const back = move(up, 100, 470)!
  expect(releasedHoldPress(back, 3000)).toBe('send')
})
