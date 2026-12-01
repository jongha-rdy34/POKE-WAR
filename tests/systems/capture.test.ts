import { describe, expect, it } from 'vitest'
import type { ContentPack } from '../../src/content/load.ts'
import { deserialize, serialize } from '../../src/core/serialize.ts'
import type { GameState } from '../../src/core/types.ts'
import { captureChance, generateEncounters, wildLevel } from '../../src/systems/roster/capture.ts'
import { advanceMonth, issueCommand, newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const C = pack.balance.capture
const start = (seed = 3, content: ContentPack = pack) =>
  newGame({ seed, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, content)
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const mine = (s: GameState) => s.encounters.filter(e => e.faction === 'kanto')
const setBalls = (s: GameState, n: number): GameState => ({
  ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, resources: { ...f.resources, pokeballs: n } } : f)),
})

describe('encounter generation', () => {
  it('a new game opens with encounters for every faction from owned nodes', () => {
    const s = start()
    for (const f of s.factions) {
      const es = s.encounters.filter(e => e.faction === f.id)
      expect(es.filter(e => !e.guaranteed)).toHaveLength(C.encountersPerMonth)
      for (const e of es) {
        expect(s.nodes.find(n => n.id === e.nodeId)?.owner).toBe(f.id)
        expect(pack.encounters[e.nodeId]!.some(x => x.species === e.species)).toBe(true)
      }
    }
  })

  it('is reproducible for the same seed', () => {
    expect(start(9).encounters).toEqual(start(9).encounters)
    expect(advanceMonth(start(9), pack).encounters).toEqual(advanceMonth(start(9), pack).encounters)
  })

  it('unresolved encounters expire at month end and new ones replace them', () => {
    const s = start()
    const next = advanceMonth(s, pack)
    const oldIds = new Set(s.encounters.map(e => e.id))
    expect(next.encounters.some(e => oldIds.has(e.id))).toBe(false)
    expect(next.encounters.filter(e => e.faction === 'kanto' && !e.guaranteed)).toHaveLength(C.encountersPerMonth)
  })

  it('guaranteed capture events happen in roughly balance.capture.guaranteedEventChance of months', () => {
    let s = start(1)
    let months = 0
    let guaranteed = 0
    for (let i = 0; i < 300; i++) {
      s = generateEncounters({ ...s, encounters: [] }, pack, i)
      months++
      if (mine(s).some(e => e.guaranteed)) guaranteed++
    }
    expect(guaranteed / months).toBeGreaterThan(C.guaranteedEventChance - 0.06)
    expect(guaranteed / months).toBeLessThan(C.guaranteedEventChance + 0.06)
  })
})

describe('wildLevel', () => {
  it('adds floor(months × wildLevelPerMonth) and caps the base spread', () => {
    const entry = { species: 'pidgey', minLevel: 5, maxLevel: 40, weight: 1 }
    for (let seed = 0; seed < 50; seed++) {
      const s = start(seed)
      const lv0 = wildLevel(s.rng, entry, 0, pack.balance).value
      expect(lv0).toBeGreaterThanOrEqual(5)
      expect(lv0).toBeLessThanOrEqual(5 + C.maxLevelSpread)
      expect(wildLevel(s.rng, entry, 10, pack.balance).value).toBe(lv0 + Math.floor(10 * C.wildLevelPerMonth))
    }
  })
})

describe('captureChance', () => {
  it('captureRate/255 × ball modifier × (1 + region bonus), capped at 1', () => {
    const f = kanto(start())
    expect(captureChance(pack.species.charmander!, f, pack)).toBeCloseTo(Math.min(1, (45 / 255) * C.ballModifier), 10)
    expect(captureChance(pack.species.pidgey!, f, pack)).toBe(1)
  })

  it('applies the region capture bonus (johto trait)', () => {
    const johto = start().factions.find(x => x.id === 'johto')!
    const bonus = pack.balance.regions.johto!.captureBonus!
    expect(captureChance(pack.species.charmander!, johto, pack)).toBeCloseTo((45 / 255) * C.ballModifier * (1 + bonus), 10)
  })
})

describe('capture commands', () => {
  it('attempt uses a pokeball and resolves the encounter', () => {
    const s = start()
    const e = mine(s)[0]!
    const after = issueCommand(s, { type: 'attempt-capture', faction: 'kanto', encounterId: e.id }, pack)
    expect(kanto(after).resources.pokeballs).toBe(kanto(s).resources.pokeballs! - 1)
    expect(after.encounters.some(x => x.id === e.id)).toBe(false)
    expect(after.log.some(l => l.type === 'capture-succeeded' || l.type === 'capture-failed')).toBe(true)
  })

  it('is rejected without pokeballs', () => {
    const s = setBalls(start(), 0)
    const after = issueCommand(s, { type: 'attempt-capture', faction: 'kanto', encounterId: mine(s)[0]!.id }, pack)
    expect(after.log.at(-1)).toMatchObject({ type: 'command-rejected', reason: expect.stringMatching(/pokeball/) })
    expect(after.encounters).toEqual(s.encounters)
  })

  it('rejects encounters of another faction', () => {
    const s = start()
    const other = s.encounters.find(e => e.faction === 'johto')!
    const after = issueCommand(s, { type: 'attempt-capture', faction: 'kanto', encounterId: other.id }, pack)
    expect(after.log.at(-1)).toMatchObject({ type: 'command-rejected' })
  })

  it('guaranteed encounters always succeed', () => {
    let s = start()
    s = { ...s, encounters: s.encounters.map(e => (e.faction === 'kanto' ? { ...e, guaranteed: true, species: 'charizard' } : e)) }
    const after = issueCommand(s, { type: 'attempt-capture', faction: 'kanto', encounterId: mine(s)[0]!.id }, pack)
    expect(kanto(after).pokemon.at(-1)?.species).toBe('charizard')
  })

  it('skip removes the encounter without using a ball', () => {
    const s = start()
    const e = mine(s)[0]!
    const after = issueCommand(s, { type: 'skip-encounter', faction: 'kanto', encounterId: e.id }, pack)
    expect(after.encounters.some(x => x.id === e.id)).toBe(false)
    expect(kanto(after).resources.pokeballs).toBe(kanto(s).resources.pokeballs)
  })

  it('same seed → same capture outcome; state survives a save round trip', () => {
    const run = () => {
      const s = start(21)
      return issueCommand(s, { type: 'attempt-capture', faction: 'kanto', encounterId: mine(s)[0]!.id }, pack)
    }
    expect(run()).toEqual(run())
    expect(deserialize(serialize(run()))).toEqual(run())
  })
})

describe('capture statistics over 1000 seeds', () => {
  function successRate(species: string, content: ContentPack): number {
    let ok = 0
    for (let seed = 1; seed <= 1000; seed++) {
      let s = start(seed, content)
      const e = mine(s)[0]!
      s = { ...s, encounters: s.encounters.map(x => (x.id === e.id ? { ...x, species, guaranteed: false } : x)) }
      s = issueCommand(s, { type: 'attempt-capture', faction: 'kanto', encounterId: e.id }, content)
      if (s.log.some(l => l.type === 'capture-succeeded')) ok++
    }
    return ok / 1000
  }

  it('higher capture rate → more captures; better ball modifier → more captures', () => {
    const low = successRate('charmander', pack) // 45
    const mid = successRate('raichu', pack) // 75
    expect(mid).toBeGreaterThan(low)
    expect(low).toBeGreaterThan((45 / 255) * C.ballModifier - 0.05)
    expect(low).toBeLessThan((45 / 255) * C.ballModifier + 0.05)
    const better = { ...pack, balance: { ...pack.balance, capture: { ...C, ballModifier: C.ballModifier * 1.5 } } }
    expect(successRate('charmander', better)).toBeGreaterThan(low)
  })
})
