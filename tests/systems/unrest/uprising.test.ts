import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { GameState, PokemonInstance } from '../../../src/core/types.ts'
import { addTension } from '../../../src/systems/battle/apply.ts'
import { recommendFormation } from '../../../src/systems/battle/deploy.ts'
import type { BattleLog } from '../../../src/systems/battle/types.ts'
import { adjacentNodes } from '../../../src/systems/league/army.ts'
import { makePokemon, recordDex } from '../../../src/systems/roster/pokemon.ts'
import { centralNodes, checkUprisings, coolingDown, reachable, touchingRegions, truceBetween, uprisingActive } from '../../../src/systems/unrest/uprising.ts'
import { targetValue } from '../../../src/ai/domains/military.ts'
import { commandBlocker, issueCommand, newGame } from '../../../src/systems/index.ts'
import { loadGame } from '../../../src/systems/save.ts'

const pack = parseContentPack(readContentDir('content'))
const U = pack.balance.uprising
const T = pack.balance.battle.tension
const game = (): GameState => newGame({ seed: 31, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const tension = (s: GameState, value: number): GameState => ({ ...s, tension: { ...s.tension, value } })
const fac = (s: GameState, id: string) => s.factions.find(f => f.id === id)!

const army = (n = 8, level = 95): PokemonInstance[] => Array.from({ length: n }, (_, i) => makePokemon(`k${i}`, 'tyranitar', level, pack))
/** Kanto with a strong squad standing next to `target`. */
function squadNextTo(s0: GameState, target: string): GameState {
  // A land neighbour without a force on it becomes Kanto's, with a strong squad on it.
  const near = adjacentNodes(target, pack).find(n => !s0.rebellions.some(r => r.nodeId === n))!
  const mons = army()
  return {
    ...s0,
    nodes: s0.nodes.map(n => (n.id === near ? { ...n, owner: 'kanto' } : n)),
    factions: s0.factions.map(f => (f.id === 'kanto' ? recordDex({ ...f, pokemon: mons, squads: [{ id: 'sq-kanto-1', nodeId: near, pokemonIds: mons.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }], nextSquadId: 2 }, ['tyranitar']) : f)),
  }
}
const invade = (s: GameState, target: string) => {
  const f = fac(s, 'kanto')
  const units = recommendFormation(f.squads[0]!.pokemonIds.map(id => ({ pokemonId: id, species: f.pokemon.find(p => p.id === id)!.species })), 'attacker', 'war', pack)
  return { type: 'invade' as const, faction: 'kanto', squadId: 'sq-kanto-1', target, tactic: 'aggressive' as const, units }
}

describe('B-1 tension', () => {
  const log = (species: string, fainted: number): BattleLog => ({
    kind: 'war', grid: { width: 12, height: 8 }, ticksPerSecond: 10, events: [], result: { winner: 'attacker', reason: 'wipeout', ticks: 10 },
    units: Array.from({ length: 3 }, (_, i) => ({ unit: i, side: i ? 'defender' as const : 'attacker' as const, pokemonId: `p${i}`, species: i ? 'rattata' : species, level: 10, maxHp: 10, hpStart: 10, hpEnd: i <= fainted && i > 0 ? 0 : 10, start: { x: 0, y: i }, fainted: i > 0 && i <= fainted, withdrawn: false, moves: [] })),
  })
  it('+1 per battle, +0.5 per fainted pokemon, +10 when a legendary fights; capped at 100', () => {
    const t0 = { battles: 0, fainted: 0, value: 0 }
    expect(addTension(t0, log('pidgey', 2), pack)).toEqual({ battles: 1, fainted: 2, value: T.perBattle + 2 * T.perFainted })
    expect(addTension(t0, log('articuno', 0), pack).value).toBe(T.perBattle + T.perLegendBattle)
    expect(addTension({ ...t0, value: 99.8 }, log('articuno', 2), pack).value).toBe(100)
  })
})

describe('B-2 minor uprising', () => {
  it('at 40 every faction loses one non-capital node to a wild force from that node\'s table', () => {
    expect(checkUprisings(tension(game(), U.minorThreshold - 0.5), pack).rebellions).toEqual([])
    const s = checkUprisings(tension(game(), U.minorThreshold), pack)
    const ups = s.rebellions.filter(r => r.kind === 'uprising')
    expect(ups.map(r => r.against).sort()).toEqual(['hoenn', 'johto', 'kanto', 'sinnoh'])
    for (const r of ups) {
      expect(Object.values(pack.capitals)).not.toContain(r.nodeId)
      const table = new Set(pack.encounters[r.nodeId]!.map(e => e.species))
      for (const u of r.units) expect(table.has(u.species)).toBe(true)
      expect(s.nodes.find(n => n.id === r.nodeId)!.owner).toBeNull()
    }
    expect(s.log.at(-1)).toMatchObject({ type: 'uprising-started', kind: 'minor' })
    // Not again while it stands.
    expect(checkUprisings(s, pack).rebellions).toHaveLength(ups.length)
  })

  it('truce: no invasions of other factions while it stands; uprisings may be attacked by anyone', () => {
    let s = checkUprisings(tension(game(), U.minorThreshold), pack)
    s = { ...squadNextTo(s, 'new-bark-town'), factions: squadNextTo(s, 'new-bark-town').factions.map(f => (f.id === 'kanto' ? { ...f, league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] } } : f)) }
    expect(uprisingActive(s)).toBe(true)
    expect(commandBlocker(s, invade(s, 'new-bark-town'), pack)).toMatch(/truce/)
    const johtoUprising = s.rebellions.find(r => r.against === 'johto')!
    const t = squadNextTo(s, johtoUprising.nodeId)
    expect(commandBlocker(t, invade(t, johtoUprising.nodeId), pack)).toBeNull() // no elite four needed for an uprising
  })

  it('putting down the last force lowers tension by 25', () => {
    let s = checkUprisings(tension(game(), 50), pack)
    // Leave only Kanto's uprising.
    const mine = s.rebellions.find(r => r.against === 'kanto')!
    s = { ...s, rebellions: [mine], nodes: s.nodes.map(n => (s.rebellions.some(r => r.nodeId === n.id && r !== mine) ? { ...n, owner: s.rebellions.find(r => r.nodeId === n.id)!.against } : n)) }
    s = squadNextTo(s, mine.nodeId)
    s = issueCommand(s, invade(s, mine.nodeId), pack)
    expect(s.rebellions).toEqual([])
    expect(s.nodes.find(n => n.id === mine.nodeId)!.owner).toBe('kanto')
    const ended = s.log.find(e => e.type === 'uprising-ended')
    expect(ended).toMatchObject({ faction: 'kanto' })
    expect(s.tension.value).toBeLessThan(50)
    expect(s.tension.value).toBe(ended?.type === 'uprising-ended' ? ended.tension : -1)
  })
})

describe('playtest-2 U: uprisings do not stall the game', () => {
  const e4 = (s: GameState): GameState => ({ ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] } } : f)) })

  it('the truce ends truceMonths after the uprising started, even while its force stands', () => {
    const s = e4(squadNextTo(checkUprisings(tension(game(), U.minorThreshold), pack), 'new-bark-town'))
    expect(commandBlocker(s, invade(s, 'new-bark-town'), pack)).toMatch(/truce/)
    const later = { ...s, turn: s.turn + U.truceMonths - 1 }
    expect(commandBlocker(later, invade(later, 'new-bark-town'), pack)).toMatch(/truce/)
    const over = { ...s, turn: s.turn + U.truceMonths }
    expect(uprisingActive(over)).toBe(true)
    expect(commandBlocker(over, invade(over, 'new-bark-town'), pack)).toBeNull()
  })

  it('minor uprising units have whole levels (playtest-7: 49.95 broke the save format)', () => {
    const s = checkUprisings(tension(game(), U.minorThreshold), pack)
    for (const r of s.rebellions) for (const u of r.units) expect(Number.isInteger(u.level), `${u.level}`).toBe(true)
  })

  it('after the last force is put down, no new uprising for cooldownMonths (playtest-6 D7)', () => {
    const ended = { ...tension(game(), U.greatThreshold), log: [...game().log, { turn: 10, type: 'uprising-ended' as const, faction: 'kanto', tension: 80 }] }
    for (let m = 10; m < 10 + U.cooldownMonths; m++) {
      const s = { ...ended, turn: m }
      expect(coolingDown(s, pack)).toBe(true)
      expect(checkUprisings(s, pack).rebellions).toEqual([])
    }
    const after = { ...ended, turn: 10 + U.cooldownMonths }
    expect(coolingDown(after, pack)).toBe(false)
    expect(checkUprisings(after, pack).rebellions.length).toBeGreaterThan(0)
    expect(U.truceMonths).toBe(2)
  })

  it('the truce covers only factions whose regions touch the uprising region', () => {
    // Only the Kanto–Johto land link: Hoenn touches nobody.
    const only = { ...pack, connections: pack.connections.filter(e => e.from === 'viridian-city' && e.to === 'new-bark-town') }
    expect([...touchingRegions('hoenn', only)]).toEqual(['hoenn'])
    expect([...touchingRegions('kanto', only)].sort()).toEqual(['johto', 'kanto'])
    const s = checkUprisings(tension(game(), U.minorThreshold), pack)
    const hoennOnly = { ...s, rebellions: s.rebellions.filter(r => r.against === 'hoenn') }
    expect(truceBetween(hoennOnly, 'kanto', 'johto', only)).toBe(false)
    expect(truceBetween(hoennOnly, 'kanto', 'johto', pack)).toBe(true) // all three regions are linked in the real map
    const kantoOnly = { ...s, rebellions: s.rebellions.filter(r => r.against === 'kanto') }
    expect(truceBetween(kantoOnly, 'kanto', 'johto', only)).toBe(true)
    expect(truceBetween(kantoOnly, 'kanto', 'hoenn', only)).toBe(false)
  })

  it('forces only appear where some faction\'s squads can reach', () => {
    const noSquads = (s: GameState): GameState => ({ ...s, factions: s.factions.map(f => ({ ...f, squads: [] })) })
    expect(checkUprisings(tension(noSquads(game()), U.minorThreshold), pack).rebellions).toEqual([])
    expect(checkUprisings(tension(noSquads(game()), U.greatThreshold), pack).rebellions).toEqual([])
    const s = checkUprisings(tension(game(), U.minorThreshold), pack)
    for (const r of s.rebellions) expect(reachable({ ...s, nodes: s.nodes.map(n => (n.id === r.nodeId ? { ...n, owner: r.against } : n)) }, r.nodeId, pack)).toBe(true)
  })

  it('Codex #5-2: a node next to an isolated own node is not reachable when no squad can walk there', () => {
    const s0 = game()
    // Hoenn holds Littleroot (its only squad) and an isolated Fortree; nobody else has squads.
    const s: GameState = {
      ...s0,
      nodes: s0.nodes.map(n => ({ ...n, owner: n.id === 'littleroot-town' || n.id === 'fortree-city' ? 'hoenn' : null })),
      factions: s0.factions.map(f => ({ ...f, squads: f.id === 'hoenn' ? [{ id: 'q', nodeId: 'littleroot-town', pokemonIds: f.pokemon.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }] : [] })),
    }
    expect(reachable(s, 'lilycove-city', pack)).toBe(false)
    expect(reachable(s, 'petalburg-city', pack)).toBe(true)
    // With the squad on Fortree, Lilycove is in reach; seizing Fortree at the same time cuts it off.
    const t: GameState = { ...s, factions: s.factions.map(f => (f.id === 'hoenn' ? { ...f, squads: [{ ...f.squads[0]!, nodeId: 'fortree-city' }] } : f)) }
    expect(reachable(t, 'lilycove-city', pack)).toBe(true)
    expect(reachable(t, 'lilycove-city', pack, new Set(['fortree-city']))).toBe(false)
    expect(checkUprisings(tension(s, U.greatThreshold), pack).rebellions.map(r => r.nodeId)).not.toContain('lilycove-city')
  })

  it('Codex #6-2: great uprising sites seized together never cut each other off', () => {
    // Only Fortree and Lilycove are "central"; Hoenn's one squad stands at Mauville.
    const narrow = { ...pack, connections: [{ from: 'fortree-city', to: 'ecruteak-city', kind: 'land' as const }, { from: 'lilycove-city', to: 'olivine-city', kind: 'sea' as const }] }
    const s0 = game()
    const s: GameState = {
      ...s0,
      nodes: s0.nodes.map(n => ({ ...n, owner: ['mauville-city', 'fortree-city', 'lilycove-city'].includes(n.id) ? 'hoenn' : null })),
      factions: s0.factions.map(f => ({ ...f, squads: f.id === 'hoenn' ? [{ id: 'q', nodeId: 'mauville-city', pokemonIds: f.pokemon.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }] : [] })),
    }
    for (let seed = 1; seed <= 12; seed++) {
      const out = checkUprisings(tension({ ...s, seed }, U.greatThreshold), narrow as typeof pack)
      const sites = out.rebellions.filter(r => r.kind === 'great-uprising').map(r => r.nodeId)
      for (const x of sites) expect(reachable(s, x, narrow as typeof pack, new Set(sites.filter(y => y !== x))), `seed ${seed}: ${sites.join(',')}`).toBe(true)
      // Fortree is the only way to Lilycove: both together would strand Lilycove.
      expect(sites.includes('fortree-city') && sites.includes('lilycove-city')).toBe(false)
    }
  })

  it('the AI drops an uprising none of its nodes is next to', () => {
    const s = checkUprisings(tension(game(), U.minorThreshold), pack)
    const johtoUp = s.rebellions.find(r => r.against === 'johto')!
    expect(targetValue(s, fac(s, 'johto'), johtoUp.nodeId, pack).value).toBeGreaterThan(0)
    expect(targetValue(s, fac(s, 'hoenn'), johtoUp.nodeId, pack).value).toBe(0) // Hoenn holds nothing next to it
  })

  it('v13 saves: forces get `since` from their id', () => {
    const s = checkUprisings(tension({ ...game(), turn: 4 }, U.minorThreshold), pack)
    const raw = JSON.parse(serialize({ ...s, turn: 6 }))
    raw.schemaVersion = 13
    for (const f of raw.factions) { f.league.eliteFourBest = 0; f.league.lastChallengeTurn = null; delete f.league.eliteFourBeaten }
    for (const r of raw.rebellions) delete r.since
    const loaded = loadGame(JSON.stringify(raw), pack)
    expect(loaded.rebellions.map(r => r.since)).toEqual(s.rebellions.map(() => 4))
  })
})

describe('B-3 great uprising and the legend registry', () => {
  it('at 75 an ownerless legend leads armies on central nodes', () => {
    const s = checkUprisings(tension(game(), U.greatThreshold), pack)
    const great = s.rebellions.filter(r => r.kind === 'great-uprising')
    expect(great).toHaveLength(Math.min(U.great.nodes, centralNodes(game(), pack).length))
    const leader = great.find(r => r.legend)!
    expect(pack.legends.uprisingCandidates).toContain(leader.legend)
    expect(leader.units[0]!.species).toBe(leader.legend)
    expect(leader.units).toHaveLength(U.great.size)
    for (const r of great) expect(Object.values(pack.capitals)).not.toContain(r.nodeId)
  })

  it('skips legends already claimed', () => {
    const claimed = Object.fromEntries(pack.legends.uprisingCandidates.slice(0, -1).map(sp => [sp, 'johto']))
    const s = checkUprisings({ ...tension(game(), U.greatThreshold), legends: claimed }, pack)
    expect(s.rebellions.find(r => r.legend)?.legend).toBe(pack.legends.uprisingCandidates.at(-1))
    const none = checkUprisings({ ...tension(game(), U.greatThreshold), legends: Object.fromEntries(pack.legends.uprisingCandidates.map(sp => [sp, 'johto'])) }, pack)
    expect(none.rebellions.filter(r => r.kind === 'great-uprising')).toEqual([])
  })

  it('beating the legend\'s force claims it; the registry blocks a second copy', () => {
    let s = checkUprisings(tension(game(), U.greatThreshold), pack)
    const leader = s.rebellions.find(r => r.legend)!
    s = squadNextTo(s, leader.nodeId)
    s = issueCommand(s, invade(s, leader.nodeId), pack)
    expect(s.legends[leader.legend!]).toBe('kanto')
    expect(fac(s, 'kanto').pokemon.filter(p => p.species === leader.legend)).toHaveLength(1)
    expect(s.log.some(e => e.type === 'legend-claimed' && e.species === leader.legend)).toBe(true)
    expect(loadGame(serialize(s), pack)).toEqual(s)
    // Legends do not count toward the roster cap: a full roster still claims it.
    let full = checkUprisings(tension(game(), U.greatThreshold), pack)
    const lead = full.rebellions.find(r => r.legend)!
    full = squadNextTo(full, lead.nodeId)
    const cap = pack.balance.roster.baseCap
    full = { ...full, factions: full.factions.map(f => (f.id === 'kanto' ? { ...f, pokemon: [...f.pokemon, ...Array.from({ length: cap - f.pokemon.length }, (_, i) => makePokemon(`f${i}`, 'tyranitar', 5, pack))] } : f)) }
    full = issueCommand(full, invade(full, lead.nodeId), pack)
    expect(full.legends[lead.legend!]).toBe('kanto')
    expect(fac(full, 'kanto').pokemon).toHaveLength(cap + 1)
    expect(() => loadGame(serialize(full), pack)).not.toThrow()
    // A save with two copies of a legend is rejected.
    const dup = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: [...f.pokemon, makePokemon('x', leader.legend!, 50, pack)], dex: [...new Set([...f.dex, leader.legend!])].sort() } : f)) }
    expect(() => loadGame(serialize(dup), pack)).toThrow(/exists 2 times/)
  })
})
