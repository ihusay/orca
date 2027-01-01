import { describe, expect, it } from 'vitest'
import * as M from './automatic-update-mode'

const eq = (a: unknown, b: unknown) => expect(a).toEqual(b)

describe('automatic-update-mode', () => {
  it('defaults unset to off while preserving explicit off, notify, and legacy true', () => {
    const [n, r, U] = [M.normalizeAutomaticUpdateMode, M.resolveAutomaticUpdateMode, undefined]
    eq([n(U), n(U, U), n(U, true), n(U, false)], ['off', 'off', 'auto', 'off'])
    eq([n('off'), n('off', false), n('notify')], ['off', 'off', 'notify'])
    eq([n('notify', false), n('auto'), n('auto', true)], ['notify', 'auto', 'auto'])
    eq([n('auto', false), r(U), r({})], ['off', 'off', 'off'])
    eq([r({ automaticUpdateMode: 'off' }), r({ automaticUpdates: false })], ['off', 'off'])
  })

  it('computes 7d check delay and treats null or future timestamps as due now', () => {
    const [hr, now, d] = [60 * 60 * 1000, 1_700_000_000_000, M.nextAutoUpdateCheckDelayMs]
    const week = 7 * 24 * hr
    eq([M.AUTO_UPDATE_CHECK_INTERVAL_MS, d(null, now), d(now + 1_000, now)], [week, 0, 0])
    eq([d(now - 2 * hr, now), d(now - week, now)], [week - 2 * hr, 0])
  })
})
