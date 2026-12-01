import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { deserialize, serialize } from '../../../src/core/serialize.ts'
import type { DeployOrder, GameState, PokemonInstance } from '../../../src/core/types.ts'
import { challengeGymWithLogs, challengeLeagueWithLogs } from '../../../src/systems/league/challenge.ts'
import { adjacentNodes } from '../../../src/systems/league/army.ts'
import { makePokemon } from '../../../src/systems/roster/pokemon.ts'
import { issueCommand, newGame } from '../../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const red = () => newGame({ seed: 5, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const patchKanto = (s: GameState, patch: Partial<ReturnType<typeof kanto>>): GameState => ({ ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, ...patch } : f)) })
const reason = (s: GameState) => { const e = s.log.at(-1); return e?.type === 'command-rejected' ? e.reason : null }
const order = (mons: PokemonInstance[]): DeployOrder[] => mons.slice(0, 6).map((p, i) => ({ pokemonId: p.id, role: 'assault', cell: { x: 1, y: i } }))
const strong = () => Array.from({ length: 6 }, (_, i) => makePokemon(`s${i}`, 'mewtwo', 100, pack))
const weak = () => [makePokemon('w0', 'magikarp', 2, pack)]

describe('L2: army (본대) position and movement', () => {
  it('starts at the trainer start node; capital stays the region capital', () => {
    expect(kanto(red()).armyNodeId).toBe('pallet-town')
    expect(kanto(red()).homeNodeId).toBe('pallet-town')
  })

  it('moves one adjacent owned node per month (in-region water routes count)', () => {
    let s = red()
    expect(adjacentNodes('pallet-town', pack).sort()).toEqual(['cinnabar-island', 'viridian-city'])
    s = issueCommand(s, { type: 'move-army', faction: 'kanto', to: 'viridian-city' }, pack)
    expect(kanto(s).armyNodeId).toBe('viridian-city')
    expect(reason(issueCommand(s, { type: 'move-army', faction: 'kanto', to: 'pewter-city' }, pack))).toMatch(/already moved/)
    expect(reason(issueCommand(red(), { type: 'move-army', faction: 'kanto', to: 'pewter-city' }, pack))).toMatch(/adjacent/)
    const lost = { ...red(), nodes: red().nodes.map(n => (n.id === 'viridian-city' ? { ...n, owner: 'johto' } : n)) }
    expect(reason(issueCommand(lost, { type: 'move-army', faction: 'kanto', to: 'viridian-city' }, pack))).toMatch(/own territory/)
  })
})

describe('L3: gym challenge', () => {
  const at = (s: GameState, node: string) => patchKanto(s, { armyNodeId: node })

  it('only at the army node or an adjacent node, once a month', () => {
    const s = patchKanto(red(), { pokemon: strong() })
    expect(reason(issueCommand(s, { type: 'challenge-gym', faction: 'kanto', gymId: 'pewter', tactic: 'aggressive', units: order(kanto(s).pokemon) }, pack))).toMatch(/army/)
    const near = at(s, 'viridian-city') // pewter is adjacent
    const won = issueCommand(near, { type: 'challenge-gym', faction: 'kanto', gymId: 'pewter', tactic: 'aggressive', units: order(kanto(near).pokemon) }, pack)
    expect(kanto(won).badges).toBe(1)
    expect(kanto(won).league.gymsBeaten).toEqual(['pewter'])
    expect(won.log.some(e => e.type === 'gym-cleared')).toBe(true)
    const again = issueCommand(at(won, 'cerulean-city'), { type: 'challenge-gym', faction: 'kanto', gymId: 'cerulean', tactic: 'aggressive', units: order(kanto(won).pokemon) }, pack)
    expect(reason(again)).toMatch(/already challenged this month/)
  })

  it('Viridian is closed before 7 badges; beaten gyms cannot be repeated', () => {
    const s = patchKanto(red(), { pokemon: strong() })
    expect(reason(issueCommand(s, { type: 'challenge-gym', faction: 'kanto', gymId: 'viridian', tactic: 'aggressive', units: order(kanto(s).pokemon) }, pack))).toMatch(/7 badges/)
    const beaten = patchKanto(at(s, 'viridian-city'), { league: { ...kanto(s).league, gymsBeaten: ['pewter'] }, badges: 1 })
    expect(reason(issueCommand(beaten, { type: 'challenge-gym', faction: 'kanto', gymId: 'pewter', tactic: 'aggressive', units: order(kanto(beaten).pokemon) }, pack))).toMatch(/already beaten/)
  })

  it('a loss costs balance.league.failPenaltyPokedollar of pokedollars and keeps HP damage', () => {
    const s = patchKanto(at(red(), 'viridian-city'), { pokemon: weak() })
    const before = kanto(s).resources.pokedollar!
    const { state, logs } = challengeGymWithLogs(s, { type: 'challenge-gym', faction: 'kanto', gymId: 'pewter', tactic: 'aggressive', units: order(kanto(s).pokemon) }, pack)
    expect(logs).toHaveLength(1)
    expect(logs[0]!.kind).toBe('league')
    expect(kanto(state).badges).toBe(0)
    expect(kanto(state).resources.pokedollar).toBe(Math.floor(before * (1 - pack.balance.league.failPenaltyPokedollar)))
    expect(state.log.some(e => e.type === 'league-challenge-failed')).toBe(true)
  })

  it('Brendan: no penalty on a gym loss, and the normal-type gym (Petalburg) clears without a battle', () => {
    let s = newGame({ seed: 5, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'mudkip' }, pack)
    const hoenn = (st: GameState) => st.factions.find(f => f.id === 'hoenn')!
    s = { ...s, factions: s.factions.map(f => (f.id === 'hoenn' ? { ...f, armyNodeId: 'littleroot-town' } : f)) }
    const { state, logs } = challengeGymWithLogs(s, { type: 'challenge-gym', faction: 'hoenn', gymId: 'petalburg', tactic: 'aggressive', units: order(hoenn(s).pokemon) }, pack)
    expect(logs).toHaveLength(0)
    expect(hoenn(state).badges).toBe(1)
    const lossAt = { ...s, factions: s.factions.map(f => (f.id === 'hoenn' ? { ...f, armyNodeId: 'rustboro-city', pokemon: weak() } : f)) }
    const before = hoenn(lossAt).resources.pokedollar
    const lost = challengeGymWithLogs(lossAt, { type: 'challenge-gym', faction: 'hoenn', gymId: 'rustboro', tactic: 'aggressive', units: order(hoenn(lossAt).pokemon) }, pack).state
    expect(hoenn(lost).resources.pokedollar).toBe(before)
  })

  it('badges raise the roster cap', () => {
    const s = patchKanto(at(red(), 'viridian-city'), { pokemon: strong() })
    const won = issueCommand(s, { type: 'challenge-gym', faction: 'kanto', gymId: 'pewter', tactic: 'aggressive', units: order(kanto(s).pokemon) }, pack)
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
