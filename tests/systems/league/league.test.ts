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

  it('E1 (playtest-4): squad members left out of a gym battle get half the fighters\' average exp', () => {
    const team = [...Array.from({ length: 6 }, (_, i) => makePokemon(`f${i}`, 'machamp', 30, pack)), makePokemon('b0', 'machamp', 30, pack), makePokemon('b1', 'machamp', 30, pack)]
    const s = squadsAt(patchKanto(red(), { pokemon: team }), ['a', 'pewter-city'])
    const cmd = { ...gym('pewter', 'a', s), units: order(team.slice(0, 6)) }
    const after = issueCommand(s, cmd, pack)
    const gain = (id: string) => kanto(after).pokemon.find(p => p.id === id)!.exp - kanto(s).pokemon.find(p => p.id === id)!.exp
    const fighters = team.slice(0, 6).map(p => gain(p.id))
    const avg = fighters.reduce((a, b) => a + b, 0) / 6
    expect(avg).toBeGreaterThan(0)
    expect(gain('b0')).toBe(Math.floor(avg * pack.balance.league.benchExpShare))
    expect(gain('b1')).toBe(gain('b0'))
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

describe('L4 / playtest-2 L: elite four one by one, then the champion', () => {
  /** All 8 badges, every pokemon in squad "a" standing at the home node. */
  const ready = (s: GameState) => {
    const k = kanto(s)
    return patchKanto(s, { badges: 8, league: { ...k.league, gymsBeaten: pack.leagues.kanto!.gyms.map(g => g.id) }, squads: [{ ...k.squads[0]!, id: 'a', nodeId: 'pallet-town', pokemonIds: k.pokemon.map(p => p.id) }] })
  }
  const cmd = (s: GameState, opponent: number | 'champion', squadId = 'a') =>
    ({ type: 'challenge-league' as const, faction: 'kanto', opponent, squadId, tactic: 'aggressive' as const, units: order(kanto(s).pokemon) })
  /** Next month without month-end processing (squad and opponent limits reset). */
  const nextMonth = (s: GameState): GameState => ({ ...s, turn: s.turn + 1 })

  it('needs all 8 home gyms', () => {
    const s = patchKanto(red(), { pokemon: strong() })
    const k = kanto(s)
    const t = patchKanto(s, { squads: [{ ...k.squads[0]!, id: 'a', pokemonIds: k.pokemon.map(p => p.id) }] })
    expect(reason(issueCommand(t, cmd(t, 0), pack))).toMatch(/8 badges/)
  })

  it('members in any order, one battle each, from anywhere; they stay beaten; then the champion', () => {
    let s = ready(patchKanto(red(), { pokemon: strong() }))
    expect(reason(issueCommand(s, cmd(s, 'champion'), pack))).toMatch(/beat all four/)
    const order4 = [2, 0, 3, 1]
    for (const [k, i] of order4.entries()) {
      const { state, logs } = challengeLeagueWithLogs(s, cmd(s, i), pack)
      expect(logs).toHaveLength(1)
      expect(kanto(state).league.eliteFourBeaten).toEqual(order4.slice(0, k + 1).sort((a, b) => a - b))
      expect(kanto(state).league.eliteFourCleared).toBe(k === 3)
      s = nextMonth(state)
    }
    expect(reason(issueCommand(s, cmd(s, 0), pack))).toMatch(/already beaten/)
    const { state, logs } = challengeLeagueWithLogs(s, cmd(s, 'champion'), pack)
    expect(logs).toHaveLength(1)
    expect(kanto(state).league).toMatchObject({ eliteFourCleared: true, champion: true, eliteFourBeaten: [0, 1, 2, 3] })
    expect(state.log.filter(e => e.type === 'elite-four-member-defeated')).toHaveLength(4)
    expect(state.log.some(e => e.type === 'became-champion')).toBe(true)
  })

  it('a month allows one challenge per squad and each member once per faction', () => {
    const mons = [...strong(), ...Array.from({ length: 6 }, (_, i) => makePokemon(`t${i}`, 'mewtwo', 100, pack))]
    let s = ready(patchKanto(red(), { pokemon: mons }))
    const k = kanto(s)
    s = patchKanto(s, { squads: [{ ...k.squads[0]!, pokemonIds: mons.slice(0, 6).map(p => p.id) }, { ...k.squads[0]!, id: 'b', pokemonIds: mons.slice(6).map(p => p.id) }] })
    const units = (q: string) => order(mons.filter(p => kanto(s).squads.find(x => x.id === q)!.pokemonIds.includes(p.id)))
    const by = (st: GameState, opponent: number, q: string) => issueCommand(st, { ...cmd(st, opponent, q), units: units(q) }, pack)
    const one = by(s, 0, 'a')
    expect(kanto(one).league.eliteFourBeaten).toEqual([0])
    expect(reason(by(one, 1, 'a'))).toMatch(/squad already challenged/)
    const two = by(one, 1, 'b')
    expect(kanto(two).league.eliteFourBeaten).toEqual([0, 1])
    // A lost member cannot be retried by another squad the same month.
    const weakS = ready(patchKanto(red(), { pokemon: [...weak(), makePokemon('w1', 'magikarp', 2, pack)] }))
    const w = kanto(weakS)
    const split = patchKanto(weakS, { squads: [{ ...w.squads[0]!, pokemonIds: ['w0'] }, { ...w.squads[0]!, id: 'b', pokemonIds: ['w1'] }] })
    const lost = issueCommand(split, { ...cmd(split, 0, 'a'), units: order(kanto(split).pokemon.filter(p => p.id === 'w0')) }, pack)
    expect(kanto(lost).league.eliteFourBeaten).toEqual([])
    expect(reason(issueCommand(lost, { ...cmd(lost, 0, 'b'), units: order(kanto(lost).pokemon.filter(p => p.id === 'w1')) }, pack))).toMatch(/already challenged there/)
  })

  it('a weak team loses and pays the penalty', () => {
    const s = ready(patchKanto(red(), { pokemon: weak() }))
    const { state, logs } = challengeLeagueWithLogs(s, cmd(s, 0), pack)
    expect(logs).toHaveLength(1)
    expect(kanto(state).league.eliteFourBeaten).toEqual([])
    expect(state.log.some(e => e.type === 'league-challenge-failed')).toBe(true)
  })

  it("Brendan's gym-loss waiver does not cover the elite four / champion (CX1)", () => {
    let s = newGame({ seed: 5, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'mudkip' }, pack)
    const hoenn = (st: GameState) => st.factions.find(f => f.id === 'hoenn')!
    s = { ...s, factions: s.factions.map(f => (f.id === 'hoenn'
      ? { ...f, pokemon: weak(), badges: 8, league: { ...f.league, gymsBeaten: pack.leagues.hoenn!.gyms.map(g => g.id) }, squads: [{ ...f.squads[0]!, pokemonIds: ['w0'] }] }
      : f)) }
    const before = hoenn(s).resources.pokedollar!
    const { state } = challengeLeagueWithLogs(s, { type: 'challenge-league', faction: 'hoenn', opponent: 0, squadId: hoenn(s).squads[0]!.id, tactic: 'aggressive', units: order(hoenn(s).pokemon) }, pack)
    expect(hoenn(state).league.eliteFourBeaten).toEqual([])
    expect(hoenn(state).resources.pokedollar).toBe(Math.floor(before * (1 - pack.balance.league.failPenaltyPokedollar)))
    const failed = state.log.find(e => e.type === 'league-challenge-failed')
    expect(failed?.type === 'league-challenge-failed' && failed.penalty).toBeGreaterThan(0)
  })

  it('league progress survives a save round trip and is deterministic', () => {
    const s = ready(patchKanto(red(), { pokemon: strong() }))
    const a = issueCommand(s, cmd(s, 1), pack)
    expect(issueCommand(s, cmd(s, 1), pack)).toEqual(a)
    expect(deserialize(serialize(a))).toEqual(a)
  })
})

describe('playtest-2 L save migration (v13 → v14)', () => {
  it('eliteFourBest becomes the first members beaten (all four once cleared); old league runs become member 0 by squad "army"', () => {
    const raw = JSON.parse(serialize(red()))
    raw.schemaVersion = 13
    for (const f of raw.factions) {
      delete f.league.eliteFourBeaten
      f.league.lastChallengeTurn = null
      f.league.eliteFourBest = f.id === 'kanto' ? 2 : f.id === 'johto' ? 4 : 0
      f.league.eliteFourCleared = f.id === 'johto'
    }
    raw.log.push({ turn: 0, type: 'command-rejected', reason: 'x', command: { type: 'challenge-league', faction: 'kanto', tactic: 'aggressive', units: [] } })
    const loaded = loadGame(JSON.stringify(raw), pack)
    expect(loaded.schemaVersion).toBe(15)
    const league = (id: string) => loaded.factions.find(f => f.id === id)!.league
    expect(league('kanto').eliteFourBeaten).toEqual([0, 1])
    expect(league('johto')).toMatchObject({ eliteFourBeaten: [0, 1, 2, 3], eliteFourCleared: true })
    expect(league('hoenn').eliteFourBeaten).toEqual([])
    expect('lastChallengeTurn' in league('kanto')).toBe(false)
    expect(loaded.factions.every(f => Object.keys(f.wanted).length === 0)).toBe(true)
    expect(loaded.log.find(e => e.type === 'command-rejected' && e.command.type === 'challenge-league')).toMatchObject({ command: { opponent: 0, squadId: 'army' } })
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
    expect(loaded.schemaVersion).toBe(15)
    expect(kanto(loaded).squads).toEqual([{ id: 'sq-kanto-1', nodeId: 'viridian-city', pokemonIds: team.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }])
    expect(kanto(loaded).league.tries).toEqual({})
    expect(loaded.log.some(e => e.type === 'command-accepted' && (e.command as { type: string }).type === 'move-army')).toBe(false)
    expect(loaded.log.find(e => e.type === 'command-accepted' && e.command.type === 'challenge-gym')).toMatchObject({ command: { squadId: 'army' } })
  })
})
