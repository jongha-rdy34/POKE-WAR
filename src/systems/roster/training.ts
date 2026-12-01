/**
 * roster: training ground — pokemon that did not fight this month gain
 * effect × (exp needed for the next level). Phase 2 has no battles yet, so
 * every pokemon counts as idle; the battle module will exclude sortied ones.
 */
import type { ContentPack } from '../../content/load.ts'
import type { GameState } from '../../core/types.ts'
import { buildingEffect } from '../economy/buildings.ts'
import { gainExp } from './evolution.ts'
import { expForLevel, MAX_LEVEL } from './exp.ts'

export function idleTraining(state: GameState, content: ContentPack): GameState {
  let s = state
  for (const f of state.factions) {
    const fraction = buildingEffect(f, 'training-ground', content)
    if (fraction <= 0) continue
    for (const p of f.pokemon) {
      if (p.level >= MAX_LEVEL) continue
      const growth = content.species[p.species]!.growthRate
      const gain = Math.round(fraction * (expForLevel(growth, p.level + 1) - expForLevel(growth, p.level)))
      s = gainExp(s, f.id, p.id, gain, content)
    }
  }
  return s
}
