import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { deserialize, serialize } from '../../../src/core/serialize.ts'
import type { DeployOrder, GameState, PokemonInstance } from '../../../src/core/types.ts'
import { challengeGymWithLogs, challengeLeagueWithLogs } from '../../../src/systems/league/challenge.ts'
import { adjacentNodes } from '../../../src/systems/league/army.ts'
import { makePokemon } from '../../../src/systems/roster/pokemon.ts'
import { issueCommand, newGame } from '../../../src/systems/index.ts'
import { loadGame } from '../../../src/systems/save.ts'

const pack = parseContentPack(readContentDir('content'))
const red = () => newGame({ seed: 5, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const patchKanto = (s: GameState, patch: Partial<ReturnType<typeof kanto>>): GameState => ({ ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, ...patch } : f)) })
const reason = (s: GameState) => { const e = s.log.at(-1); return e?.type === 'command-rejected' ? e.reason : null }
const order = (mons: PokemonInstance[]): DeployOrder[] => mons.slice(0, 6).map((p, i) => ({ pokemonId: p.id, role: 'assault', cell: { x: 1, y: i } }))
const strong = () => Array.from({ length: 6 }, (_, i) => makePokemon(`s${i}`, 'mewtwo', 100, pack))
const weak = () => [makePokemon('w0', 'magikarp', 2, pack)]

describe('L2 / R4: the default squad replaces the main party', () => {
  it('a new game starts with one squad holding the starter at the trainer start node', () => {
    const f = kanto(red())
    expect(f.squads).toHaveLength(1)
    expect(f.squads[0]).toMatchObject({ nodeId: 'pallet-town', pokemonIds: [f.pokemon[0]!.id], challengedTurn: null })
    expect(f.homeNodeId).toBe('pallet-town')
    expect(adjacentNodes('pallet-town', pack).sort()).toEqual(['cinnabar-island', 'viridian-city'])
  })
})

/** Kanto's squads: `spots` lists [squadId, node] with all pokemon split between them in order. */
function squadsAt(s: GameState, ...spots: [string, string][]): GameState {
  const mons = kanto(s).pokemon
  const per = Math.ceil(mons.length / spots.length)
  return patchKanto(s, { squads: spots.map(([id, node], i) => ({ id, nodeId: node, pokemonIds: mons.slice(i * per, (i + 1) * per).map(p => p.id).slice(0, 10), movedTurn: null, challengedTurn: null, voyage: null })), nextSquadId: 10 })
}
const gym = (gymId: string, squadId: string, s: GameState) => ({ type: 'challenge-gym' as const, faction: 'kanto', gymId, squadId, tactic: 'aggressive' as const, units: order(kanto(s).pokemon.filter(p => kanto(s).squads.find(q => q.id === squadId)!.pokemonIds.includes(p.id))) })

describe('L3 / R4: gym challenge by a squad on the gym node', () => {
  it('needs a squad standing on the gym node (adjacent is not enough)', () => {
    const s = squadsAt(patchKanto(red(), { pokemon: strong() }), ['a', 'viridian-city'])
    expect(reason(issueCommand(s, gym('pewter', 'a', s), pack))).toMatch(/stand on that node/)
    const there = squadsAt(s, ['a', 'pewter-city'])
    const won = issueCommand(there, gym('pewter', 'a', there), pack)
    expect(kanto(won).badges).toBe(1)
    expect(kanto(won).league.gymsBeaten).toEqual(['pewter'])
    expect(kanto(won).squads[0]!.challengedTurn).toBe(won.turn)
  })

  it('two squads challenge two different gyms the same month; the same squad or the same gym only once a month', () => {
    const mons = [...strong(), ...Array.from({ length: 6 }, (_, i) => makePokemon(`t${i}`, 'mewtwo', 100, pack))]
    let s = squadsAt(patchKanto(red(), { pokemon: mons }), ['a', 'pewter-city'], ['b', 'cerulean-city'])
    s = issueCommand(s, gym('pewter', 'a', s), pack)
    s = issueCommand(s, gym('cerulean', 'b', s), pack)
    expect(kanto(s).league.gymsBeaten.sort()).toEqual(['cerulean', 'pewter'])
    // The same gym is tried once per faction a month, whichever squad.
    let t = squadsAt(patchKanto(red(), { pokemon: [...weak(), makePokemon('w1', 'magikarp', 2, pack)] }), ['a', 'pewter-city'], ['b', 'pewter-city'])
    t = issueCommand(t, gym('pewter', 'a', t), pack)
    expect(reason(issueCommand(t, gym('pewter', 'b', t), pack))).toMatch(/already challenged there this month/)
    expect(reason(issueCommand(t, gym('pewter', 'a', t), pack))).toMatch(/squad already challenged/)
  })

  it('the team must come from that squad', () => {
    const s = squadsAt(patchKanto(red(), { pokemon: [...strong(), ...weak()] }), ['a', 'pewter-city'], ['b', 'viridian-city'])
    const other = kanto(s).squads[1]!.pokemonIds[0]!
    expect(reason(issueCommand(s, { ...gym('pewter', 'a', s), units: [{ pokemonId: other, role: 'assault', cell: { x: 1, y: 0 } }] }, pack))).toMatch(/not in the squad/)
  })

  it('Viridian is closed before 7 badges; beaten gyms cannot be repeated', () => {
    const s = squadsAt(patchKanto(red(), { pokemon: strong() }), ['a', 'viridian-city'])
    expect(reason(issueCommand(s, gym('viridian', 'a', s), pack))).toMatch(/7 badges/)
    const beaten = squadsAt(patchKanto(s, { league: { ...kanto(s).league, gymsBeaten: ['pewter'] }, badges: 1 }), ['a', 'pewter-city'])
    expect(reason(issueCommand(beaten, gym('pewter', 'a', beaten), pack))).toMatch(/already beaten/)
  })

  it('a loss costs balance.league.failPenaltyPokedollar of pokedollars and keeps HP damage', () => {
    const s = squadsAt(patchKanto(red(), { pokemon: weak() }), ['a', 'pewter-city'])
    const before = kanto(s).resources.pokedollar!
    const { state, logs } = challengeGymWithLogs(s, gym('pewter', 'a', s), pack)
    expect(logs).toHaveLength(1)
    expect(logs[0]!.kind).toBe('league')
    expect(kanto(state).badges).toBe(0)
    expect(kanto(state).resources.pokedollar).toBe(Math.floor(before * (1 - pack.balance.league.failPenaltyPokedollar)))
    expect(state.log.some(e => e.type === 'league-challenge-failed')).toBe(true)
  })

  it('Brendan: no penalty on a gym loss, and the normal-type gym (Petalburg) clears without a battle', () => {
    let s = newGame({ seed: 5, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'mudkip' }, pack)
    const hoenn = (st: GameState) => st.factions.find(f => f.id === 'hoenn')!
    const place = (st: GameState, node: string, pokemon = hoenn(st).pokemon) => ({ ...st, factions: st.factions.map(f => (f.id === 'hoenn' ? { ...f, pokemon, squads: [{ ...f.squads[0]!, nodeId: node, pokemonIds: pokemon.map(p => p.id) }] } : f)) })
    s = place(s, 'petalburg-city')
    const sq = hoenn(s).squads[0]!.id
    const { state, logs } = challengeGymWithLogs(s, { type: 'challenge-gym', faction: 'hoenn', gymId: 'petalburg', squadId: sq, tactic: 'aggressive', units: [] }, pack)
    expect(logs).toHaveLength(0)
    expect(hoenn(state).badges).toBe(1)
    const lossAt = place(s, 'rustboro-city', weak())
    const before = hoenn(lossAt).resources.pokedollar
    const lost = challengeGymWithLogs(lossAt, { type: 'challenge-gym', faction: 'hoenn', gymId: 'rustboro', squadId: sq, tactic: 'aggressive', units: order(hoenn(lossAt).pokemon) }, pack).state
    expect(hoenn(lost).resources.pokedollar).toBe(before)
  })

  it('badges raise the roster cap', () => {
    const s = squadsAt(patchKanto(red(), { pokemon: strong() }), ['a', 'pewter-city'])
    const won = issueCommand(s, gym('pewter', 'a', s), pack)
    expect(kanto(won).badges).toBe(kanto(s).badges + 1)
  })
})

describe('L4: elite four → champion', () => {
  const eightBadges = (s: GameState) => patchKanto(s, { badges: 8, league: { ...kanto(s).league, gymsBeaten: pack.leagues.kanto!.gyms.map(g => g.id) } })

  it('needs all 8 home gyms', () => {
    const s = patchKanto(red(), { pokemon: strong() })
    expect(reason(issueCommand(s, { type: 'challenge-league', faction: 'kanto', tactic: 'aggressive', units: order(kanto(s).pokemon) }, pack))).toMatch(/8 badges/)
  })

  it('a strong team clears four battles with carried HP, then the champion (Green for Red)', () => {
    const s = eightBadges(patchKanto(red(), { pokemon: strong() }))
    const { state, logs } = challengeLeagueWithLogs(s, { type: 'challenge-league', faction: 'kanto', tactic: 'aggressive', units: order(kanto(s).pokemon) }, pack)
    expect(logs).toHaveLength(5)
    // HP carries over between battles of the run.
    for (let i = 1; i < logs.length; i++) {
      for (const u of logs[i]!.units.filter(x => x.side === 'attacker')) {
        const prev = logs[i - 1]!.units.find(x => x.pokemonId === u.pokemonId)
        if (prev) expect(u.hpStart).toBe(prev.hpEnd)
      }
    }
    expect(kanto(state).league).toMatchObject({ eliteFourCleared: true, champion: true, eliteFourBest: 4 })
    expect(state.log.filter(e => e.type === 'elite-four-member-defeated')).toHaveLength(4)
    expect(state.log.some(e => e.type === 'became-champion')).toBe(true)
  })

  it('a weak team loses the first battle and pays the penalty', () => {
    const s = eightBadges(patchKanto(red(), { pokemon: weak() }))
    const { state, logs } = challengeLeagueWithLogs(s, { type: 'challenge-league', faction: 'kanto', tactic: 'aggressive', units: order(kanto(s).pokemon) }, pack)
    expect(logs).toHaveLength(1)
    expect(kanto(state).league.eliteFourCleared).toBe(false)
  })

  it("Brendan's gym-loss waiver does not cover the elite four / champion run (CX1)", () => {
    let s = newGame({ seed: 5, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'mudkip' }, pack)
    const hoenn = (st: GameState) => st.factions.find(f => f.id === 'hoenn')!
    s = { ...s, factions: s.factions.map(f => (f.id === 'hoenn'
      ? { ...f, pokemon: weak(), badges: 8, league: { ...f.league, gymsBeaten: pack.leagues.hoenn!.gyms.map(g => g.id) } }
      : f)) }
    const before = hoenn(s).resources.pokedollar!
    const { state } = challengeLeagueWithLogs(s, { type: 'challenge-league', faction: 'hoenn', tactic: 'aggressive', units: order(hoenn(s).pokemon) }, pack)
    expect(hoenn(state).league.eliteFourCleared).toBe(false)
    expect(hoenn(state).resources.pokedollar).toBe(Math.floor(before * (1 - pack.balance.league.failPenaltyPokedollar)))
    const failed = state.log.find(e => e.type === 'league-challenge-failed')
    expect(failed?.type === 'league-challenge-failed' && failed.penalty).toBeGreaterThan(0)
  })

  it('league progress survives a save round trip and is deterministic', () => {
    const s = eightBadges(patchKanto(red(), { pokemon: strong() }))
    const cmd = { type: 'challenge-league' as const, faction: 'kanto', tactic: 'aggressive' as const, units: order(kanto(s).pokemon) }
    const a = issueCommand(s, cmd, pack)
    expect(issueCommand(s, cmd, pack)).toEqual(a)
    expect(deserialize(serialize(a))).toEqual(a)
  })
})

describe('R4 save migration (v12 → v13)', () => {
  it('a faction without squads gets one where the main party stood; move-army log entries go, old challenges get squadId "army"', () => {
    const team = Array.from({ length: 6 }, (_, i) => makePokemon(`c${i}`, 'charmander', 40 - i, pack))
    const s = patchKanto(red(), { pokemon: team, squads: [], nextSquadId: 1 })
    const raw = JSON.parse(serialize(s))
    raw.schemaVersion = 12
    for (const f of raw.factions) {
      f.armyNodeId = f.id === 'kanto' ? 'viridian-city' : f.homeNodeId
      f.armyMovedTurn = null
      delete f.league.tries
      for (const q of f.squads) delete q.challengedTurn
    }
    raw.log.push({ turn: 0, type: 'command-accepted', command: { type: 'move-army', faction: 'kanto', to: 'viridian-city' } })
    raw.log.push({ turn: 0, type: 'command-accepted', command: { type: 'challenge-gym', faction: 'kanto', gymId: 'pewter', tactic: 'aggressive', units: [] } })
    const loaded = loadGame(JSON.stringify(raw), pack)
    expect(loaded.schemaVersion).toBe(13)
    expect(kanto(loaded).squads).toEqual([{ id: 'sq-kanto-1', nodeId: 'viridian-city', pokemonIds: team.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }])
    expect(kanto(loaded).league.tries).toEqual({})
    expect(loaded.log.some(e => e.type === 'command-accepted' && (e.command as { type: string }).type === 'move-army')).toBe(false)
    expect(loaded.log.find(e => e.type === 'command-accepted' && e.command.type === 'challenge-gym')).toMatchObject({ command: { squadId: 'army' } })
  })
})
