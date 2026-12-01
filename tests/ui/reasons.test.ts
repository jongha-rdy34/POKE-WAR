import { describe, expect, it } from 'vitest'
import { reasonKo } from '../../src/ui/reasons.ts'

// Rejection reasons the systems return for commands the UI offers (review I6).
const REASONS = [
  'game has ended', 'gym opens after 7 badges', 'needs 2 badge(s) (has 0)', 'needs all 8 badges of your league',
  'already at max level 5', 'already at max level', 'home node is not controlled', 'not enough pokeballs', 'not enough pokedollars',
  'not enough resources', 'needs an evolution stone or pokedollars for the alternative', 'trade evolution needs the exchange building',
  'only female pokemon evolve this way', 'only male pokemon evolve this way', 'evolves by level (gain exp)',
  'special evolution condition not supported yet (spin)', 'appears when it evolves by level (needs room and a pokeball)', 'no rare candy', 'roster full', 'node is not yours',
  'army already moved this month', '"route-1" is not adjacent to the army', 'the army can only move inside own territory',
  'gym is not in your territory', 'the army must be at the gym node or next to it', 'gym already beaten',
  'already challenged this month', 'already champion', 'no league for this region', 'choose at least one pokemon',
  'at most 6 pokemon', 'pokemon "pk-3" cannot battle this month', 'pokemon "pk-3" chosen twice', 'two pokemon on the same cell',
  'cell 5,0 is outside the deploy zone', 'no open encounter "e-1" for this faction',
]

describe('reasonKo', () => {
  it.each(REASONS)('"%s" has a specific Korean text', r => {
    const ko = reasonKo(r)
    expect(ko).not.toBe(reasonKo('something unexpected'))
    expect(ko).not.toMatch(/[a-z]{3}/i)
  })

  it('keeps numbers from the reason', () => {
    expect(reasonKo('gym opens after 7 badges')).toBe('배지 7개 이후 열림')
    expect(reasonKo('at most 6 pokemon')).toBe('최대 6마리까지 출전')
  })

  it('never shows English for an unknown reason', () => {
    expect(reasonKo('something unexpected')).not.toMatch(/[a-z]/i)
  })
})
