import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/core/rng.ts'
import type { ContentPack } from '../../src/content/load.ts'
import { deserialize, serialize } from '../../src/core/serialize.ts'
import type { GameState } from '../../src/core/types.ts'
import { captureChance, encounterOdds, generateEncounters, monthlyEncounterSlots, openNodes, pruneEncounters, wildForm, wildLevel } from '../../src/systems/roster/capture.ts'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { advanceMonth, commandBlocker, issueCommand, newGame } from '../../src/systems/index.ts'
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
  it('one encounter per owned node per month (node level 1), from that node', () => {
    const s = start()
    for (const f of s.factions) {
      const es = s.encounters.filter(e => e.faction === f.id)
      const owned = s.nodes.filter(n => n.owner === f.id)
      expect(es.filter(e => !e.guaranteed)).toHaveLength(owned.length)
      expect(new Set(es.filter(e => !e.guaranteed).map(e => e.nodeId))).toEqual(new Set(owned.map(n => n.id)))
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
    expect(next.encounters.filter(e => e.faction === 'kanto' && !e.guaranteed)).toHaveLength(next.nodes.filter(n => n.owner === 'kanto').length)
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

describe('wild level (SPEC-delta-playtest1 R2)', () => {
  it('playtest-7 C2: the random event draws only wanted species when any are set; otherwise any species', () => {
    const always = { ...pack, balance: { ...pack.balance, capture: { ...C, guaranteedEventChance: 1 } } }
    let s = start(3, always)
    const node = s.nodes.find(n => n.owner === 'kanto' && (pack.encounters[n.id]?.length ?? 0) > 1)!
    const target = pack.encounters[node.id]!.at(-1)!.species
    s = { ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, wanted: { [node.id]: [target] } } : f)) }
    const species = new Set<string>()
    for (let m = 1; m <= 40; m++) {
      const g = generateEncounters({ ...s, rng: createRng(m) }, always, m)
      const ev = mine(g).filter(e => e.guaranteed)
      expect(ev).toHaveLength(1)
      expect(ev[0]!.nodeId).toBe(node.id)
      species.add(ev[0]!.species)
    }
    // Only the wanted species (or the form it has grown into at that level).
    const forms = new Set([target, ...pack.species[target]!.evolution.to.map(t => t.species), ...pack.species[target]!.evolution.to.flatMap(t => pack.species[t.species]!.evolution.to.map(x => x.species))])
    for (const sp of species) expect(forms.has(sp), sp).toBe(true)
    expect(C.wantedWeight).toBe(5)
  })

  it('top-6 average + offset in [offset0, offset1]; the tail [tail0, tail1] at about tailChance', () => {
    const W = C.wild
    let tail = 0
    const n = 2000
    let rng = start(1).rng
    for (let i = 0; i < n; i++) {
      const d = wildLevel(rng, 30, pack.balance)
      rng = d.rng
      const off = d.value - 30
      if (off > W.offset[1]) {
        tail++
        expect(off).toBeGreaterThanOrEqual(W.tail[0])
        expect(off).toBeLessThanOrEqual(W.tail[1])
      } else expect(off).toBeGreaterThanOrEqual(W.offset[0])
    }
    expect(tail / n).toBeGreaterThan(W.tailChance - 0.03)
    expect(tail / n).toBeLessThan(W.tailChance + 0.03)
    expect(wildLevel(rng, 1, pack.balance).value).toBeGreaterThanOrEqual(1)
  })

  it('first month: encounters sit around the starter level (no Lv24 gyarados on turn one)', () => {
    const s = start()
    const avg = kanto(s).pokemon.reduce((a, p) => a + p.level, 0) / kanto(s).pokemon.length
    for (const e of mine(s)) {
      expect(e.level).toBeGreaterThanOrEqual(Math.round(avg) + C.wild.offset[0])
      expect(e.level).toBeLessThanOrEqual(Math.round(avg) + C.wild.tail[1])
    }
  })

  it('a species that would have evolved by that level appears evolved (plain level evolutions only)', () => {
    const rng = start().rng
    const full = parseContentPack(readContentDir('content'))
    expect(wildForm(rng, 'magikarp', 30, full).value).toBe('gyarados')
    expect(wildForm(rng, 'magikarp', 10, full).value).toBe('magikarp')
    expect(wildForm(rng, 'charmander', 40, full).value).toBe('charizard')
    expect(wildForm(rng, 'eevee', 60, full).value).toBe('eevee') // stone / friendship evolutions are not applied
  })
})

describe('open nodes (SPEC-delta-playtest1 R1)', () => {
  const full = parseContentPack(readContentDir('content'))
  const game = () => newGame({ seed: 3, playerRegion: 'johto', playerTrainer: 'ethan', gender: 'male', length: 36, starterChoice: 'cyndaquil' }, full)
  it('start node, gym-less neighbours; closed nodes get no encounters; a cleared gym opens its node and gym-less neighbours', () => {
    let s = game()
    const f = s.factions.find(x => x.id === 'johto')!
    const open = openNodes(s, 'johto', full)
    expect(open.has(f.homeNodeId)).toBe(true)
    const gyms = full.leagues.johto!.gyms
    for (const g of gyms) expect(open.has(g.nodeId)).toBe(g.nodeId === f.homeNodeId)
    for (const e of s.encounters.filter(x => x.faction === 'johto')) expect(open.has(e.nodeId)).toBe(true)
    const far = gyms.find(g => !open.has(g.nodeId))!
    s = { ...s, factions: s.factions.map(x => (x.id === 'johto' ? { ...x, league: { ...x.league, gymsBeaten: [far.id] } } : x)) }
    const after = openNodes(s, 'johto', full)
    expect(after.has(far.nodeId)).toBe(true)
    expect(monthlyEncounterSlots(s, 'johto', full)).toBeGreaterThan(monthlyEncounterSlots(game(), 'johto', full))
  })

  it('nodes taken in another region are open', () => {
    let s = game()
    s = { ...s, nodes: s.nodes.map(n => (n.id === 'pewter-city' ? { ...n, owner: 'johto' } : n)) }
    expect(openNodes(s, 'johto', full).has('pewter-city')).toBe(true)
  })
})

describe('node levels (SPEC-delta-balance-capture §5)', () => {
  it('a level-N node gives N encounters a month', () => {
    let s = start()
    s = { ...s, nodes: s.nodes.map(n => (n.id === 'pallet-town' ? { ...n, level: 3 } : n)) }
    expect(monthlyEncounterSlots(s, 'kanto', pack)).toBe(3 + 2)
    s = generateEncounters({ ...s, encounters: [] }, pack, 1)
    expect(mine(s).filter(e => !e.guaranteed && e.nodeId === 'pallet-town')).toHaveLength(3)
  })

  it('upgrade-node raises the level up to max, paying balance costs; foreign nodes are rejected', () => {
    let s = start()
    s = { ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, resources: { ...f.resources, pokedollar: 100000 } } : f)) }
    const up = (st: GameState, nodeId = 'pallet-town') => issueCommand(st, { type: 'upgrade-node', faction: 'kanto', nodeId }, pack)
    s = up(s)
    expect(s.nodes.find(n => n.id === 'pallet-town')!.level).toBe(2)
    expect(kanto(s).resources.pokedollar).toBe(100000 - C.nodeLevelCosts[0]!.pokedollar!)
    s = up(up(s))
    expect(s.nodes.find(n => n.id === 'pallet-town')!.level).toBe(C.nodeLevelCosts.length + 1)
    expect(s.log.at(-1)).toMatchObject({ type: 'command-rejected', reason: expect.stringMatching(/max level/) })
    expect(up(start(), 'new-bark-town').log.at(-1)).toMatchObject({ type: 'command-rejected', reason: expect.stringMatching(/not yours/) })
  })
})

describe('captureChance', () => {
  const base = (rate: number) => C.floor + (C.ceiling - C.floor) * (rate / 255)
  it('(floor + (ceiling − floor) × rate/255) × ball modifier × (1 + region bonus), capped at 1', () => {
    const f = kanto(start())
    expect(captureChance(pack.species.charmander!, f, pack)).toBeCloseTo(Math.min(1, base(45) * C.ballModifier), 10)
    expect(captureChance(pack.species.pidgey!, f, pack)).toBeCloseTo(Math.min(1, base(255) * C.ballModifier), 10)
  })

  it('each friendly-shop level adds shopBonusPerLevel', () => {
    const f = kanto(start())
    const lv3 = { ...f, buildings: { 'friendly-shop': 3 } }
    expect(captureChance(pack.species.charmander!, lv3, pack) - captureChance(pack.species.charmander!, f, pack)).toBeCloseTo(3 * C.shopBonusPerLevel, 10)
  })

  it('applies the region capture bonus (johto trait)', () => {
    const johto = start().factions.find(x => x.id === 'johto')!
    const bonus = pack.balance.regions.johto!.captureBonus!
    expect(captureChance(pack.species.charmander!, johto, pack)).toBeCloseTo(base(45) * C.ballModifier * (1 + bonus), 10)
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
    const expected = (C.floor + (C.ceiling - C.floor) * (45 / 255)) * C.ballModifier
    expect(low).toBeGreaterThan(expected - 0.05)
    expect(low).toBeLessThan(expected + 0.05)
    const better = { ...pack, balance: { ...pack.balance, capture: { ...C, ballModifier: C.ballModifier * 1.3 } } }
    expect(successRate('charmander', better)).toBeGreaterThan(low)
  })
})

describe('Codex review #4-1: encounters on a node that closed', () => {
  const full = parseContentPack(readContentDir('content'))
  it('capture is refused once the node is no longer open, and month end drops such encounters', () => {
    let s = newGame({ seed: 3, playerRegion: 'johto', playerTrainer: 'ethan', gender: 'male', length: 36, starterChoice: 'cyndaquil' }, full)
    const enc = s.encounters.find(e => e.faction === 'johto')!
    // The node defects (rebels) after the draw.
    s = { ...s, nodes: s.nodes.map(n => (n.id === enc.nodeId ? { ...n, owner: null } : n)) }
    const cmd = { type: 'attempt-capture' as const, faction: 'johto', encounterId: enc.id }
    expect(commandBlocker(s, cmd, full)).toBe('the node is closed')
    expect(pruneEncounters(s, full).encounters.some(e => e.id === enc.id)).toBe(false)
  })
})

describe('playtest-2 W: wanted pokemon', () => {
  const full = parseContentPack(readContentDir('content'))
  const fresh = (seed: number) => newGame({ seed, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, full)
  const s0 = fresh(1)
  const node = [...openNodes(s0, 'kanto', full)].sort().find(n => (full.encounters[n]?.length ?? 0) >= 4)!
  const table = full.encounters[node]!
  // A mid-weight species that wild forms never evolve into or out of (so draws count exactly).
  const inTable = new Set(table.map(e => e.species))
  const target = table.find(e => e.weight >= 3 && e.weight <= 15
    && full.species[e.species]!.evolution.to.every(l => l.trigger !== 'level')
    && !inTable.has(full.species[e.species]!.evolution.from ?? ''))!.species
  const want = (s: GameState, species: string[]) => issueCommand(s, { type: 'set-wanted', faction: 'kanto', nodeId: node, species }, full)

  it('only species of that node\'s table, at most wantedMax, on an open node', () => {
    expect(commandBlocker(s0, { type: 'set-wanted', faction: 'kanto', nodeId: node, species: ['mewtwo'] }, full)).toMatch(/does not appear/)
    const four = [...new Set(table.map(e => e.species))].slice(0, full.balance.capture.wantedMax + 1)
    if (four.length > full.balance.capture.wantedMax) expect(commandBlocker(s0, { type: 'set-wanted', faction: 'kanto', nodeId: node, species: four }, full)).toMatch(/at most/)
    expect(commandBlocker(s0, { type: 'set-wanted', faction: 'kanto', nodeId: node, species: [target, target] }, full)).toMatch(/twice/)
    const closed = s0.nodes.find(n => n.owner !== 'kanto' && (full.encounters[n.id]?.length ?? 0) > 0)!
    expect(commandBlocker(s0, { type: 'set-wanted', faction: 'kanto', nodeId: closed.id, species: [full.encounters[closed.id]![0]!.species] }, full)).toMatch(/closed/)
    const set = want(s0, [target])
    expect(kanto(set).wanted).toEqual({ [node]: [target] })
    expect(kanto(want(set, [])).wanted).toEqual({})
    expect(deserialize(serialize(set))).toEqual(set)
  })

  it(`a wanted species is drawn about ×wantedWeight as often (sim over 1500 seeds)`, () => {
    const total = table.reduce((a, e) => a + e.weight, 0)
    const w = table.filter(e => e.species === target).reduce((a, e) => a + e.weight, 0)
    const W = full.balance.capture.wantedWeight
    const share = (wanted: boolean) => {
      let hit = 0
      let all = 0
      for (let seed = 1; seed <= 1500; seed++) {
        let s = fresh(seed)
        if (wanted) s = want(s, [target])
        const drawn = generateEncounters(s, full, 1).encounters.filter(e => e.faction === 'kanto' && e.nodeId === node && !e.guaranteed) // regular draws (the random event is wanted-only, playtest-7 C2)
        all += drawn.length
        hit += drawn.filter(e => e.species === target).length
      }
      return hit / all
    }
    const base = share(false)
    const boosted = share(true)
    expect(base).toBeCloseTo(w / total, 1)
    const expected = (w * W) / (total - w + w * W)
    expect(Math.abs(boosted - expected)).toBeLessThan(0.04)
    expect(boosted).toBeGreaterThan(base * 2)
  })
})

describe('playtest-2 UI C: node card data', () => {
  const full = parseContentPack(readContentDir('content'))
  const s0 = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, full)
  const open = openNodes(s0, 'kanto', full)

  it('a closed node of ours cannot be raised', () => {
    const closed = s0.nodes.find(n => n.owner === 'kanto' && !open.has(n.id))!
    const rich = { ...s0, factions: s0.factions.map(f => (f.id === 'kanto' ? { ...f, resources: { ...f.resources, pokedollar: 99999 } } : f)) }
    expect(commandBlocker(rich, { type: 'upgrade-node', faction: 'kanto', nodeId: closed.id }, full)).toMatch(/closed/)
    expect(commandBlocker(rich, { type: 'upgrade-node', faction: 'kanto', nodeId: [...open][0]! }, full)).toBeNull()
  })

  it('encounter odds sum to 1 and weigh wanted species', () => {
    const node = [...open].sort().find(n => (full.encounters[n]?.length ?? 0) >= 3)!
    const odds = encounterOdds(s0, 'kanto', node, full)
    expect(odds.reduce((a, o) => a + o.chance, 0)).toBeCloseTo(1, 6)
    const sp = odds[odds.length - 1]!.species
    const s = issueCommand(s0, { type: 'set-wanted', faction: 'kanto', nodeId: node, species: [sp] }, full)
    const after = encounterOdds(s, 'kanto', node, full).find(o => o.species === sp)!
    expect(after.wanted).toBe(true)
    expect(after.chance).toBeGreaterThan(odds.find(o => o.species === sp)!.chance * 2)
  })
})
