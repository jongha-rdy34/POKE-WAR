import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { GameEvent, GameState, PokemonInstance } from '../../../src/core/types.ts'
import { recommendFormation } from '../../../src/systems/battle/deploy.ts'
import { collectIncome } from '../../../src/systems/economy/income.ts'
import { makePokemon, recordDex } from '../../../src/systems/roster/pokemon.ts'
import { checkRebels, rebelGroupsFor } from '../../../src/systems/unrest/rebels.ts'
import { monthlyDelta, syncStabilityRegions, updateStability } from '../../../src/systems/unrest/stability.ts'
import { commandBlocker, issueCommand, newGame } from '../../../src/systems/index.ts'
import { loadGame } from '../../../src/systems/save.ts'

const pack = parseContentPack(readContentDir('content'))
const U = pack.balance.unrest
const game = (trainer = 'red', region = 'kanto', starter: string | undefined = 'charmander'): GameState =>
  newGame({ seed: 12, playerRegion: region, playerTrainer: trainer, gender: 'male', length: 36, ...(starter ? { starterChoice: starter } : {}) }, pack)
const fac = (s: GameState, id: string) => s.factions.find(f => f.id === id)!
const setStab = (s: GameState, id: string, st: Record<string, number>): GameState => ({ ...s, factions: s.factions.map(f => (f.id === id ? { ...f, stability: { ...f.stability, ...st } } : f)) })
const give = (s: GameState, node: string, to: string): GameState => ({ ...s, nodes: s.nodes.map(n => (n.id === node ? { ...n, owner: to } : n)) })
const withEvents = (s: GameState, events: GameEvent[]): GameState => ({ ...s, log: [...s.log, ...events] })

describe('U-1 stability per faction × region', () => {
  it('home region starts at 70; an occupied region appears at 50 and disappears when lost', () => {
    let s = game()
    expect(fac(s, 'kanto').stability).toEqual({ kanto: pack.balance.economy.stability.start })
    s = syncStabilityRegions(give(s, 'new-bark-town', 'kanto'), pack)
    expect(fac(s, 'kanto').stability).toEqual({ johto: U.occupiedStart, kanto: 70 })
    s = syncStabilityRegions(give(s, 'new-bark-town', 'johto'), pack)
    expect(fac(s, 'kanto').stability).toEqual({ kanto: 70 })
  })

  it('monthly: occupied −5 per node (averaged), peaceful +3, berry shortage −10', () => {
    let s = syncStabilityRegions(give(game(), 'new-bark-town', 'kanto'), pack)
    expect(monthlyDelta(s, fac(s, 'kanto'), pack)).toEqual({ johto: -U.monthly.occupiedDecay + U.monthly.peaceful, kanto: U.monthly.peaceful })
    s = withEvents(s, [{ turn: s.turn, type: 'berry-shortage', faction: 'kanto', missing: 5 }])
    expect(monthlyDelta(s, fac(s, 'kanto'), pack).kanto).toBe(U.monthly.peaceful - U.monthly.berryShortage)
  })

  it('home region: non-champion invasion −15 (and no peaceful bonus), league win +20', () => {
    const s = game()
    const inv = withEvents(s, [{ turn: s.turn, type: 'invasion', faction: 'kanto', defender: 'johto', nodeId: 'new-bark-town', won: true, champion: false, garrison: true }])
    expect(monthlyDelta(inv, fac(inv, 'kanto'), pack).kanto).toBe(-U.monthly.nonChampionInvasion)
    const champ = withEvents(s, [{ turn: s.turn, type: 'invasion', faction: 'kanto', defender: 'johto', nodeId: 'new-bark-town', won: true, champion: true, garrison: true }])
    expect(monthlyDelta(champ, fac(champ, 'kanto'), pack).kanto).toBe(0)
    const gym = withEvents(s, [{ turn: s.turn, type: 'gym-cleared', faction: 'kanto', gymId: 'pewter', leader: '웅', badges: 1, auto: false }])
    expect(monthlyDelta(gym, fac(gym, 'kanto'), pack).kanto).toBe(U.monthly.leagueWin + U.monthly.peaceful)
  })

  it('trainer abilities: Silver peaceful −30%, Maxie non-port occupation −3, Archie ports lose nothing', () => {
    const silver = game('silver', 'johto', undefined)
    expect(monthlyDelta(silver, fac(silver, 'johto'), pack).johto).toBeCloseTo(U.monthly.peaceful * 0.7)
    const maxie = syncStabilityRegions(give(game('maxie', 'hoenn', undefined), 'new-bark-town', 'hoenn'), pack)
    expect(monthlyDelta(maxie, fac(maxie, 'hoenn'), pack).johto).toBe(-3 + U.monthly.peaceful)
    const archie = syncStabilityRegions(give(game('archie', 'hoenn', undefined), 'olivine-city', 'hoenn'), pack)
    expect(monthlyDelta(archie, fac(archie, 'hoenn'), pack).johto).toBe(0 + U.monthly.peaceful)
    const archieLand = syncStabilityRegions(give(game('archie', 'hoenn', undefined), 'new-bark-town', 'hoenn'), pack)
    expect(monthlyDelta(archieLand, fac(archieLand, 'hoenn'), pack).johto).toBe(-U.monthly.occupiedDecay + U.monthly.peaceful)
  })

  it('a squad stationed on an occupied node eases its decay to 2; the better of ability and garrison wins', () => {
    const squad = (s: GameState, id: string, node: string): GameState => ({ ...s, factions: s.factions.map(f => (f.id === id ? { ...f, squads: [{ id: `sq-${id}-1`, nodeId: node, pokemonIds: [f.pokemon[0]!.id], movedTurn: null, challengedTurn: null, voyage: null }] } : f)) })
    const red = syncStabilityRegions(give(game(), 'new-bark-town', 'kanto'), pack)
    const g = squad(red, 'kanto', 'new-bark-town')
    expect(monthlyDelta(g, fac(g, 'kanto'), pack).johto).toBe(-U.monthly.garrisonedDecay + U.monthly.peaceful)
    // Archie's port (0) stays 0 with a squad; Maxie's non-port 3 becomes 2.
    const archie = syncStabilityRegions(give(game('archie', 'hoenn', undefined), 'olivine-city', 'hoenn'), pack)
    const a = squad(archie, 'hoenn', 'olivine-city')
    expect(monthlyDelta(a, fac(a, 'hoenn'), pack).johto).toBe(0 + U.monthly.peaceful)
    const maxie = syncStabilityRegions(give(game('maxie', 'hoenn', undefined), 'new-bark-town', 'hoenn'), pack)
    const m = squad(maxie, 'hoenn', 'new-bark-town')
    expect(monthlyDelta(m, fac(m, 'hoenn'), pack).johto).toBe(-U.monthly.garrisonedDecay + U.monthly.peaceful)
  })

  it('stays within 0..100 and logs changes', () => {
    let s = setStab(game(), 'kanto', { kanto: 99 })
    s = updateStability(s, pack)
    expect(fac(s, 'kanto').stability.kanto).toBe(100)
    expect(s.log.filter(e => e.type === 'stability-changed' && e.faction === 'kanto').at(-1)).toMatchObject({ type: 'stability-changed', faction: 'kanto', from: 99 })
    s = updateStability(withEvents(setStab(s, 'kanto', { kanto: 4 }), [{ turn: s.turn, type: 'berry-shortage', faction: 'kanto', missing: 1 }]), pack)
    expect(fac(s, 'kanto').stability.kanto).toBe(0)
  })

  it('below 50 a region produces 25% less', () => {
    const rich = collectIncome(game(), pack)
    const poor = collectIncome(setStab(game(), 'kanto', { kanto: 49 }), pack)
    const got = (s: GameState) => fac(s, 'kanto').resources.berries! - fac(game(), 'kanto').resources.berries!
    expect(got(poor)).toBeLessThan(got(rich))
    expect(got(poor)).toBe(Math.floor(got(rich) * (1 - pack.balance.economy.stability.lowPenalty) + 1e-9))
  })
})

describe('U-2 / U-3 rebels', () => {
  it('the group depends on the region leader (data-driven)', () => {
    expect(rebelGroupsFor(game('red'), 'kanto', pack).map(g => g.id)).toEqual(['team-rocket'])
    expect(rebelGroupsFor(game('giovanni', 'kanto', undefined), 'kanto', pack).map(g => g.id)).toEqual(['kanto-resistance'])
    expect(rebelGroupsFor(game('maxie', 'hoenn', undefined), 'hoenn', pack).map(g => g.id)).toEqual(['team-aqua'])
    expect(rebelGroupsFor(game('archie', 'hoenn', undefined), 'hoenn', pack).map(g => g.id)).toEqual(['team-magma'])
    expect(rebelGroupsFor(game('brendan', 'hoenn', 'mudkip'), 'hoenn', pack).map(g => g.id).sort()).toEqual(['team-aqua', 'team-magma'])
    expect(rebelGroupsFor(game(), 'johto', pack).map(g => g.id)).toEqual(['rocket-remnant'])
  })

  it('below 30: one rebel force seizes a non-capital, unguarded node; the node stops producing', () => {
    let s = setStab(game(), 'kanto', { kanto: 29 })
    s = checkRebels(s, pack)
    expect(s.rebellions).toHaveLength(1)
    const r = s.rebellions[0]!
    expect(r).toMatchObject({ kind: 'rebels', group: 'team-rocket', against: 'kanto' })
    expect(r.nodeId).not.toBe(pack.capitals.kanto)
    expect(r.units).toHaveLength(U.rebels.size)
    expect(s.nodes.find(n => n.id === r.nodeId)!.owner).toBeNull()
    expect(s.log.at(-1)).toMatchObject({ type: 'rebellion-started', defected: false })
    // Only one force per faction × region while it stands (above the defect threshold).
    expect(checkRebels(s, pack).rebellions).toHaveLength(1)
  })

  it('below 10: one more node defects every month', () => {
    let s = setStab(game(), 'kanto', { kanto: 5 })
    s = checkRebels(s, pack)
    s = checkRebels({ ...s, turn: s.turn + 1 }, pack)
    expect(s.rebellions).toHaveLength(2)
    expect(s.log.filter(e => e.type === 'rebellion-started').map(e => e.type === 'rebellion-started' && e.defected)).toEqual([false, true])
  })

  it('suppression: the faction can always attack its own rebels; winning returns the node and +10 stability', () => {
    let s = checkRebels(setStab(game(), 'kanto', { kanto: 25 }), pack)
    const node = s.rebellions[0]!.nodeId
    const neighbour = s.nodes.find(n => n.owner === 'kanto' && pack.regions.flatMap(r => r.edges).some(e => (e.from === node && e.to === n.id) || (e.to === node && e.from === n.id)))!.id
    const army: PokemonInstance[] = Array.from({ length: 6 }, (_, i) => makePokemon(`k${i}`, 'machamp', 90, pack))
    s = { ...s, factions: s.factions.map(f => (f.id === 'kanto' ? recordDex({ ...f, pokemon: army, squads: [{ id: 'sq-kanto-1', nodeId: neighbour, pokemonIds: army.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }], nextSquadId: 2 }, ['machamp']) : f)) }
    const units = recommendFormation(army.map(p => ({ pokemonId: p.id, species: p.species })), 'attacker', 'war', pack)
    const cmd = { type: 'invade' as const, faction: 'kanto', squadId: 'sq-kanto-1', target: node, tactic: 'aggressive' as const, units }
    expect(commandBlocker(s, cmd, pack)).toBeNull()
    s = issueCommand(s, cmd, pack)
    expect(s.nodes.find(n => n.id === node)!.owner).toBe('kanto')
    expect(s.rebellions).toEqual([])
    expect(fac(s, 'kanto').stability.kanto).toBe(25 + U.rebels.suppressBonus)
    expect(s.log.some(e => e.type === 'rebellion-suppressed' && e.against === 'kanto')).toBe(true)
    expect(loadGame(serialize(s), pack)).toEqual(s)
  })

  it('a v8 save gets home stability and occupied regions at their start values', () => {
    const s = give(game(), 'new-bark-town', 'kanto')
    const raw = JSON.parse(serialize(s)) as Record<string, unknown> & { factions: Record<string, unknown>[] }
    raw.schemaVersion = 8
    delete raw.rebellions
    for (const f of raw.factions) delete f.stability
    const loaded = loadGame(JSON.stringify(raw), pack)
    expect(fac(loaded, 'kanto').stability).toEqual({ johto: U.occupiedStart, kanto: 70 })
    expect(loaded.rebellions).toEqual([])
  })
})
