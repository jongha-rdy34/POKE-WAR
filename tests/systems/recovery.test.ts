import { describe, expect, it } from 'vitest'
import type { GameState, PokemonInstance } from '../../src/core/types.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { canBattle, monthlyRecovery, recoveryRate } from '../../src/systems/roster/recovery.ts'
import { maxHp } from '../../src/systems/roster/stats.ts'
import { slotTraining, teamAverage, trainingSlots } from '../../src/systems/roster/training.ts'
import { validateDeploy } from '../../src/systems/battle/deploy.ts'
import { power } from '../../src/ai/domains/power.ts'
import { advanceMonth, issueCommand, newGame } from '../../src/systems/index.ts'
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

describe('training slots (playtest-2 T)', () => {
  const T = pack.balance.roster.training
  const train = (s: GameState, ids: string[]) => issueCommand(s, { type: 'set-training', faction: 'johto', pokemonIds: ids }, pack)
  const reason = (s: GameState) => { const e = s.log.at(-1); return e?.type === 'command-rejected' ? e.reason : null }

  it('slots = training-ground level × slotsPerLevel, at most maxSlots; none without the building', () => {
    const f = (level: number) => johto(setup([], level ? { 'training-ground': level } : {}))
    expect(trainingSlots(f(0), pack)).toBe(0)
    expect(trainingSlots(f(1), pack)).toBe(Math.min(T.maxSlots, T.slotsPerLevel))
    expect(trainingSlots(f(5), pack)).toBe(Math.min(T.maxSlots, 5 * T.slotsPerLevel))
    expect(reason(train(setup([makePokemon('a', 'charmander', 10, pack)]), ['a']))).toMatch(/training ground/)
    const many = Array.from({ length: T.slotsPerLevel + 1 }, (_, i) => makePokemon(`m${i}`, 'charmander', 10, pack))
    expect(reason(train(setup(many, { 'training-ground': 1 }), many.map(p => p.id)))).toMatch(/at most/)
  })

  it('only assigned pokemon gain effect × exp-to-next-level a month; the others nothing; it can trigger evolution', () => {
    const fraction = pack.balance.buildings['training-ground']!.effect[4]!
    let s = setup([makePokemon('a', 'charmander', 10, pack), makePokemon('b', 'charmander', 10, pack)], { 'training-ground': 5 })
    s = train(s, ['a'])
    const need = expForLevel('medium-slow', 11) - expForLevel('medium-slow', 10)
    const after = slotTraining(s, pack)
    expect(mon(after, 'a').exp - mon(s, 'a').exp).toBe(Math.round(fraction * need))
    expect(mon(after, 'b').exp).toBe(mon(s, 'b').exp)
    let t = train(setup([{ ...makePokemon('c', 'charmander', 15, pack), exp: expForLevel('medium-slow', 16) - 1 }], { 'training-ground': 1 }), ['c'])
    t = slotTraining(t, pack)
    expect(mon(t, 'c').species).toBe('charmeleon')
  })

  it('D3 catch-up: a low trainee reaches the main team average in catchUpTurns[ground level] turns', () => {
    for (const ground of [1, 3, 5]) {
      const team = Array.from({ length: 6 }, (_, i) => makePokemon(`t${i}`, 'charizard', 40, pack))
      let s = train(setup([...team, makePokemon('low', 'charmander', 10, pack)], { 'training-ground': ground }), ['low'])
      const turns = T.catchUpTurns[ground - 1]!
      for (let i = 0; i < turns - 1; i++) s = { ...slotTraining(s, pack), turn: s.turn + 1 }
      expect(mon(s, 'low').level, `ground ${ground}: not yet after ${turns - 1}`).toBeLessThan(40)
      s = slotTraining(s, pack)
      expect(mon(s, 'low').level, `ground ${ground}: arrived after ${turns}`).toBeGreaterThanOrEqual(40)
    }
  })

  it('D3: the target ignores the trainee itself; at the average it only grows slowly', () => {
    const team = Array.from({ length: 6 }, (_, i) => makePokemon(`t${i}`, 'charizard', 30, pack))
    const s = train(setup([...team, makePokemon('top', 'charizard', 50, pack)], { 'training-ground': 5 }), ['top'])
    const need = expForLevel('medium-slow', 51) - expForLevel('medium-slow', 50)
    const gained = mon(slotTraining(s, pack), 'top').exp - mon(s, 'top').exp
    expect(gained).toBe(Math.round(pack.balance.buildings['training-ground']!.effect[4]! * need))
    expect(teamAverage(johto(s), pack, 'top')).toBe(30)
  })

  it('a trainee leaves its squad and cannot battle; joining a squad ends its training', () => {
    let s = setup([makePokemon('a', 'charmander', 10, pack), makePokemon('b', 'charmander', 10, pack)], { 'training-ground': 1 })
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, squads: [{ id: 'q', nodeId: f.homeNodeId, pokemonIds: ['a', 'b'], movedTurn: null, challengedTurn: null, voyage: null }] } : f)) }
    s = train(s, ['a'])
    expect(johto(s).squads[0]!.pokemonIds).toEqual(['b'])
    expect(validateDeploy(s, 'johto', [{ pokemonId: 'a', role: 'assault', cell: { x: 0, y: 0 } }], 'mock', pack)).toMatch(/in training/)
    s = issueCommand(s, { type: 'set-squad', faction: 'johto', squadId: 'q', pokemonIds: ['a', 'b'] }, pack)
    expect(johto(s).training).toEqual([])
    expect(validateDeploy(s, 'johto', [{ pokemonId: 'a', role: 'assault', cell: { x: 0, y: 0 } }], 'mock', pack)).toBeNull()
  })

  it('a pokemon that fought this month cannot start training this month', () => {
    const s = setup([{ ...makePokemon('a', 'charmander', 10, pack), lastBattleTurn: 0 }], { 'training-ground': 1 })
    expect(reason(train(s, ['a']))).toMatch(/fought this month/)
    expect(johto(train({ ...s, turn: 1 }, ['a'])).training).toEqual(['a'])
  })

  it('the AI fills its slots with the strongest pokemon outside its squads', () => {
    const mons = [makePokemon('top', 'charizard', 50, pack), ...Array.from({ length: 4 }, (_, i) => makePokemon(`b${i}`, 'charmander', 10 + i, pack))]
    let s = setup(mons, { 'training-ground': 1 })
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, controller: 'ai' as const, squads: [{ id: 'q', nodeId: f.homeNodeId, pokemonIds: ['top'], movedTurn: null, challengedTurn: null, voyage: null }] } : f)) }
    const c = power(s, { faction: 'johto', content: pack } as Parameters<typeof power>[1]).find(x => x.key === 'training')!
    const after = c.run(s)!
    expect([...johto(after).training].sort()).toEqual(['b2', 'b3'])
  })
})
