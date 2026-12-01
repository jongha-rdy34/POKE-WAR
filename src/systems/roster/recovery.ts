/** roster: HP carries over; monthly recovery (SPEC 체력 지속). */
import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState, PokemonInstance } from '../../core/types.ts'
import { buildingEffect } from '../economy/buildings.ts'
import { maxHp } from './stats.ts'

export function recoveryRate(faction: Faction, content: ContentPack): number {
  return content.balance.recovery.monthlyRate + buildingEffect(faction, 'pokemon-center', content)
}

/** A pokemon that fainted in month t sits out month t+1 (SPEC: 기절하면 다음 달 출전 불가). */
export function canBattle(mon: PokemonInstance, turn: number): boolean {
  return mon.hp > 0 && (mon.faintedTurn === null || turn > mon.faintedTurn + 1)
}

export function monthlyRecovery(state: GameState, content: ContentPack): GameState {
  return {
    ...state,
    factions: state.factions.map(f => {
      const rate = recoveryRate(f, content)
      return {
        ...f,
        pokemon: f.pokemon.map(p => {
          const max = maxHp(content.species[p.species]!, p.level, content.balance)
          return { ...p, hp: Math.min(max, p.hp + Math.ceil(max * rate)) }
        }),
      }
    }),
  }
}
