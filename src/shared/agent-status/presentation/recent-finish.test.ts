import { describe, expect, it } from 'vitest'
import { finishedRecently } from './recent-finish'

const HOUR = 60 * 60 * 1000
const now = 1_800_000_000_000

describe('finishedRecently', () => {
  it('ends at one day', () => {
    expect(finishedRecently(now, now)).toBe(true)
    expect(finishedRecently(now - 24 * HOUR + 1, now)).toBe(true)
    expect(finishedRecently(now - 24 * HOUR, now)).toBe(false)
  })

  it('takes a host clock slightly ahead as just now, and an unknown time as old', () => {
    expect(finishedRecently(now + 5_000, now)).toBe(true)
    expect(finishedRecently(0, now)).toBe(false)
    expect(finishedRecently(null, now)).toBe(false)
  })
})
