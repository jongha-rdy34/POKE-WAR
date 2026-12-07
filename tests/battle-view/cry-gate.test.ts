import { describe, expect, it } from 'vitest'
import { createCryGate } from '../../src/battle-view/cry-gate.ts'

describe('playtest-8 S2: legend cry only once per battle', () => {
  it('on: first use per legend only; off: every use; a new battle starts afresh', () => {
    const gate = createCryGate()
    expect([gate('lugia', true), gate('lugia', true), gate('mewtwo', true), gate('lugia', true)]).toEqual([true, false, true, false])
    expect(gate('lugia', false)).toBe(true)
    expect(createCryGate()('lugia', true)).toBe(true)
  })
})
