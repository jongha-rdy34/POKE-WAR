import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import type { GameState, PokemonInstance } from '../../src/core/types.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { requiredFriendshipMonths, specialEvolutions } from '../../src/systems/roster/special-evolution.ts'
import { newGame } from '../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const E = pack.balance.evolution

function world(mons: PokemonInstance[], research = 0): GameState {
  const s = newGame({ seed: 1, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 36 }, pack)
  return {
    ...s,
    factions: s.factions.map(f => (f.id === 'johto'
      ? { ...f, pokemon: mons, buildings: research ? { 'research-lab': research } : {} }
      : f)),
  }
}
const mon = (s: GameState, id = 'x') => s.factions.find(f => f.id === 'johto')!.pokemon.find(p => p.id === id)!

/** Runs the month-end check for turns 0..n-1 and returns the first turn the species changed, or null. */
function evolvedAtTurn(start: GameState, months: number): number | null {
  let s = start
  for (let t = 0; t < months; t++) {
    s = specialEvolutions({ ...s, turn: t }, pack)
    if (mon(s).species !== mon(start).species) return t
  }
  return null
}

describe('friendship evolutions: months held, shortened by the research lab', () => {
  it('required months = max(min, base − perLevel × research level)', () => {
    expect(requiredFriendshipMonths(0, pack.balance)).toBe(E.friendshipBaseMonths)
    expect(requiredFriendshipMonths(3, pack.balance)).toBe(Math.max(E.friendshipMinMonths, E.friendshipBaseMonths - 3 * E.friendshipMonthsPerResearchLevel))
    expect(requiredFriendshipMonths(5, pack.balance)).toBe(Math.max(E.friendshipMinMonths, E.friendshipBaseMonths - 5 * E.friendshipMonthsPerResearchLevel))
  })

  it.each([[0], [3], [5]])('golbat → crobat with research lab Lv%i evolves after the required months', research => {
    const golbat = { ...makePokemon('x', 'golbat', 25, pack), acquiredTurn: 0 }
    const need = requiredFriendshipMonths(research, pack.balance)
    // Held months at the end of turn t = t − acquiredTurn + 1.
    expect(evolvedAtTurn(world([golbat], research), 12)).toBe(need - 1)
    const s = specialEvolutions({ ...world([golbat], research), turn: need - 1 }, pack)
    expect(mon(s).species).toBe('crobat')
    expect(s.log.at(-1)).toMatchObject({ type: 'evolved', from: 'golbat', to: 'crobat' })
  })

  it('species without a level condition still need balance.evolution.friendshipMinLevel', () => {
    const pichu = { ...makePokemon('x', 'pichu', E.friendshipMinLevel - 1, pack), acquiredTurn: -20 }
    expect(evolvedAtTurn(world([pichu]), 3)).toBeNull()
    const ok = { ...pichu, level: E.friendshipMinLevel }
    expect(evolvedAtTurn(world([ok]), 1)).toBe(0)
  })
})

describe('time-of-day evolutions use month parity', () => {
  it('eevee → espeon in a day month, umbreon in a night month', () => {
    const eevee = { ...makePokemon('x', 'eevee', 20, pack), acquiredTurn: -20 }
    const dayTurn = E.dayMonths === 'odd' ? 0 : 1 // turn 0 = month 1 (odd)
    const nightTurn = 1 - dayTurn
    expect(mon(specialEvolutions({ ...world([eevee]), turn: dayTurn }, pack)).species).toBe('espeon')
    expect(mon(specialEvolutions({ ...world([eevee]), turn: nightTurn }, pack)).species).toBe('umbreon')
  })
})

describe('move / held-item / party conditions are replaced by a level', () => {
  it('lickitung → lickilicky at balance.evolution.conditionLevel', () => {
    const below = { ...makePokemon('x', 'lickitung', E.conditionLevel - 1, pack), acquiredTurn: 0 }
    expect(evolvedAtTurn(world([below]), 3)).toBeNull()
    expect(mon(specialEvolutions(world([{ ...below, level: E.conditionLevel }]), pack)).species).toBe('lickilicky')
  })

  it('sneasel (held item + night) needs the level and a night month', () => {
    const sneasel = { ...makePokemon('x', 'sneasel', E.conditionLevel, pack), acquiredTurn: 0 }
    const nightTurn = E.dayMonths === 'odd' ? 1 : 0
    expect(mon(specialEvolutions({ ...world([sneasel]), turn: 1 - nightTurn }, pack)).species).toBe('sneasel')
    expect(mon(specialEvolutions({ ...world([sneasel]), turn: nightTurn }, pack)).species).toBe('weavile')
  })

  it('nincada → shedinja (shed) stays unsupported; ninjask comes from its level link', () => {
    const nincada = { ...makePokemon('x', 'nincada', 50, pack), acquiredTurn: -50 }
    expect(mon(specialEvolutions(world([nincada]), pack)).species).toBe('nincada')
  })
})

describe('acquiredTurn', () => {
  it('captured/added pokemon record the turn they joined', () => {
    const s = world([])
    expect(newGame({ seed: 1, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 36 }, pack)
      .factions.find(f => f.id === 'johto')!.pokemon.every(p => p.acquiredTurn === 0)).toBe(true)
    expect(s.turn).toBe(0)
  })
})
