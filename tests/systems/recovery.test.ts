import { describe, expect, it } from 'vitest'
import type { GameState, PokemonInstance } from '../../src/core/types.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { canBattle, monthlyRecovery, recoveryRate } from '../../src/systems/roster/recovery.ts'
import { maxHp } from '../../src/systems/roster/stats.ts'
import { idleTraining } from '../../src/systems/roster/training.ts'
import { advanceMonth, newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const start = () => newGame({ seed: 2, playerRegion: 'johto', playerTrainer: 'ethan', gender: 'male', length: 36, starterChoice: 'chikorita' }, pack)
const johto = (s: GameState) => s.factions.find(f => f.id === 'johto')!
function setup(mons: PokemonInstance[], buildings: Record<string, number> = {}): GameState {
  const s = start()
  return { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: mons, buildings } : f)) }
}
const mon = (s: GameState, id: string) => johto(s).pokemon.find(p => p.id === id)!
const MAX = maxHp(pack.species.charizard!, 50, pack.balance)

describe('recovery', () => {
  it('heals balance.recovery.monthlyRate of max HP without a pokemon center', () => {
    const s = monthlyRecovery(setup([{ ...makePokemon('a', 'charizard', 50, pack), hp: 1 }]), pack)
    expect(mon(s, 'a').hp).toBe(1 + Math.ceil(MAX * pack.balance.recovery.monthlyRate))
  })

  it('pokemon center levels add to the rate and never overheal', () => {
    const base = recoveryRate(johto(setup([])), pack)
    const lv1 = recoveryRate(johto(setup([], { 'pokemon-center': 1 })), pack)
    const lv5 = recoveryRate(johto(setup([], { 'pokemon-center': 5 })), pack)
    expect(lv1).toBeGreaterThan(base)
    expect(lv5).toBeGreaterThan(lv1)
    const s = monthlyRecovery(setup([{ ...makePokemon('a', 'charizard', 50, pack), hp: MAX - 1 }], { 'pokemon-center': 5 }), pack)
    expect(mon(s, 'a').hp).toBe(MAX)
  })

  it('fainted pokemon recover HP but cannot fight the following month', () => {
    let s = setup([{ ...makePokemon('a', 'charizard', 50, pack), hp: 0, faintedTurn: 0 }])
    expect(canBattle(mon(s, 'a'), s.turn)).toBe(false)
    s = advanceMonth(s, pack) // turn 1: the month after fainting
    expect(mon(s, 'a').hp).toBeGreaterThan(0)
    expect(canBattle(mon(s, 'a'), s.turn)).toBe(false)
    s = advanceMonth(s, pack) // turn 2
    expect(canBattle(mon(s, 'a'), s.turn)).toBe(true)
  })
})

describe('idle training', () => {
  it('gives nothing without a training ground', () => {
    const s = setup([makePokemon('a', 'charmander', 10, pack)])
    expect(mon(idleTraining(s, pack), 'a').exp).toBe(mon(s, 'a').exp)
  })

  it('gives effect × exp-to-next-level and can trigger evolution', () => {
    const fraction = pack.balance.buildings['training-ground']!.effect[4]!
    const s = setup([makePokemon('a', 'charmander', 10, pack)], { 'training-ground': 5 })
    const need = expForLevel('medium-slow', 11) - expForLevel('medium-slow', 10)
    expect(mon(idleTraining(s, pack), 'a').exp - mon(s, 'a').exp).toBe(Math.round(fraction * need))
    let t = setup([{ ...makePokemon('b', 'charmander', 15, pack), exp: expForLevel('medium-slow', 16) - 1 }], { 'training-ground': 1 })
    t = idleTraining(t, pack)
    expect(mon(t, 'b').species).toBe('charmeleon')
  })
})
