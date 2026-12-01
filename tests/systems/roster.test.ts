import { describe, expect, it } from 'vitest'
import { GameSetupError } from '../../src/core/create-game.ts'
import { deserialize, serialize } from '../../src/core/serialize.ts'
import type { GameState } from '../../src/core/types.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { addPokemon, rosterCap } from '../../src/systems/roster/pokemon.ts'
import { computeStats } from '../../src/systems/roster/stats.ts'
import { issueCommand, newGame as createGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const start = () => createGame({ seed: 3, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!

describe('computeStats (original formula, IV/EV fixed in balance, neutral nature)', () => {
  it('Lv50 charizard is within ±5% of the reference (IV 31, EV 0): 153/104/98/129/105/120', () => {
    const ref = { hp: 153, attack: 104, defense: 98, spAttack: 129, spDefense: 105, speed: 120 }
    const got = computeStats(pack.species.charizard!, 50, pack.balance)
    for (const [k, v] of Object.entries(ref)) {
      const g = got[k as keyof typeof ref]
      expect(Math.abs(g - v) / v, `${k}: ${g} vs ${v}`).toBeLessThanOrEqual(0.05)
    }
  })

  it('stats grow with level', () => {
    const lo = computeStats(pack.species.pikachu!, 10, pack.balance)
    const hi = computeStats(pack.species.pikachu!, 60, pack.balance)
    expect(hi.hp).toBeGreaterThan(lo.hp)
    expect(hi.speed).toBeGreaterThan(lo.speed)
  })
})

describe('starters', () => {
  it('gives fixed starters plus the chosen one at the starter level, full HP', () => {
    const team = kanto(start()).pokemon
    expect(team.map(p => p.species)).toEqual(['pikachu', 'charmander'])
    for (const p of team) {
      expect(p.level).toBe(pack.balance.roster.starterLevel)
      expect(p.hp).toBe(computeStats(pack.species[p.species]!, p.level, pack.balance).hp)
      expect(p.exp).toBe(expForLevel(pack.species[p.species]!.growthRate, p.level))
      expect(p.faintedTurn).toBeNull()
    }
    expect(new Set(start().factions.flatMap(f => f.pokemon.map(p => p.id))).size).toBe(3)
  })

  it('requires a valid choice when the trainer offers one', () => {
    const base = { seed: 3, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36 } as const
    expect(() => createGame(base, pack)).toThrow(GameSetupError)
    expect(() => createGame({ ...base, starterChoice: 'pidgey' }, pack)).toThrow(GameSetupError)
  })

  it('AI factions pick one of their choices', () => {
    const johto = start().factions.find(f => f.id === 'johto')!
    expect(johto.pokemon.map(p => p.species)).toEqual(['chikorita'])
  })
})

describe('roster cap', () => {
  it('is base + badges × perBadge', () => {
    const r = pack.balance.roster
    expect(rosterCap({ ...kanto(start()), badges: 3 }, pack.balance)).toBe(r.baseCap + 3 * r.capPerBadge)
  })

  it('refuses to add beyond the cap and logs roster-full', () => {
    let s = start()
    const cap = rosterCap(kanto(s), pack.balance)
    while (kanto(s).pokemon.length < cap) s = addPokemon(s, 'kanto', 'pidgey', 3, pack).state
    const r = addPokemon(s, 'kanto', 'rattata', 3, pack)
    expect(r.added).toBe(false)
    expect(kanto(r.state).pokemon).toHaveLength(cap)
    expect(r.state.log.at(-1)).toMatchObject({ type: 'roster-full', faction: 'kanto', species: 'rattata' })
  })

  it('release frees a slot; unknown ids are rejected', () => {
    const s = start()
    const id = kanto(s).pokemon[0]!.id
    const after = issueCommand(s, { type: 'release-pokemon', faction: 'kanto', pokemonId: id }, pack)
    expect(kanto(after).pokemon.map(p => p.id)).not.toContain(id)
    const bad = issueCommand(s, { type: 'release-pokemon', faction: 'kanto', pokemonId: 'nope' }, pack)
    expect(bad.log.at(-1)).toMatchObject({ type: 'command-rejected' })
  })

  it('pokemon survive a save round trip', () => {
    const s = addPokemon(start(), 'kanto', 'pidgey', 7, pack).state
    expect(deserialize(serialize(s))).toEqual(s)
  })
})
