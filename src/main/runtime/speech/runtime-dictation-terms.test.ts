import { describe, expect, it } from 'vitest'
import { addPersonalTerms, removePersonalTerms } from './runtime-dictation-terms'

describe('personal dictation terms', () => {
  it('appends new terms and keeps a repeated one once', () => {
    expect(
      addPersonalTerms(
        [{ term: 'Orca' }],
        [{ term: 'Orca' }, { term: 'Helios', heardAs: 'Hilary' }]
      )
    ).toEqual([{ term: 'Orca' }, { term: 'Helios', heardAs: 'Hilary' }])
  })

  it('refuses to go over the limit instead of dropping terms', () => {
    const full = Array.from({ length: 500 }, (_, index) => ({ term: `t${index}` }))
    expect(addPersonalTerms(full, [{ term: 't1' }])).toHaveLength(500)
    expect(() => addPersonalTerms(full, [{ term: 'one more' }])).toThrow('at most 500')
  })

  it('removes every entry with that spelling, whatever its case', () => {
    expect(
      removePersonalTerms(
        [{ term: 'Helios' }, { term: 'Helios', heardAs: 'Hilary' }, { term: 'Orca' }],
        ['helios']
      )
    ).toEqual([{ term: 'Orca' }])
  })
})
