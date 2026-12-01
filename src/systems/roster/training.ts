/**
 * roster: training ground — pokemon that did not fight this month gain
 * effect × (exp needed for the next level). Pokemon that fought this month
 * (lastBattleTurn === turn) are skipped.
 */
import type { ContentPack } from '../../content/load.ts'
import type { GameState } from '../../core/types.ts'
import { buildingEffect } from '../economy/buildings.ts'
import { expRate } from '../battle/apply.ts'
import { gainExp } from './evolution.ts'
import { expForLevel, MAX_LEVEL } from './exp.ts'

export function idleTraining(state: GameState, content: ContentPack): GameState {
  let s = state
  const rate = expRate(state.length, content)
  for (const f of state.factions) {
    const fraction = buildingEffect(f, 'training-ground', content)
    if (fraction <= 0) continue
    for (const p of f.pokemon) {
      if (p.level >= MAX_LEVEL || p.lastBattleTurn === state.turn) continue
      const growth = content.species[p.species]!.growthRate
      const gain = Math.round(fraction * (expForLevel(growth, p.level + 1) - expForLevel(growth, p.level)) * rate)
      s = gainExp(s, f.id, p.id, gain, content)
    }
  }
  return s
}
