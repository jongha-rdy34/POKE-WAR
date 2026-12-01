/**
 * Representative-move rules (SPEC 기술, SPEC-battle.md §대표 기술).
 * A species knows its primary type's move for its table stage, plus its
 * secondary type's move for the same stage. Species overrides replace both.
 */
import type { ContentPack } from './load.ts'
import type { Move, Species } from './schema.ts'

type Stage = 1 | 2 | 3

/** Which column of moves-by-type a species uses. */
export function tableStage(stage: Stage, maxStage: Stage): Stage {
  if (maxStage === 1) return 3 // does not evolve → final table
  if (maxStage === 2) return stage === 1 ? 1 : 3 // two-stage line → 1, then final
  return stage
}

type MoveTables = Pick<ContentPack, 'movesByType' | 'moveOverrides'>

export function movesForSpecies(species: Species, content: MoveTables): string[] {
  const override = content.moveOverrides.species[species.id]
  if (override) return [...override]
  const col = tableStage(species.evolution.stage, species.evolution.maxStage) - 1
  return species.types.map(t => content.movesByType[t]?.[col]).filter((id): id is string => id !== undefined)
}

export interface BattleMove {
  id: string
  type: Move['type']
  damageClass: Move['damageClass']
  power: number
  /** Percent, or null = never misses. */
  accuracy: number | null
  contact: boolean
  /** Tiles. */
  range: number
  cooldownTicks: number
  area: boolean
}

export function battleMove(move: Move, content: Pick<ContentPack, 'moveOverrides' | 'balance'>): BattleMove {
  const o = content.moveOverrides.moves[move.id] ?? {}
  const b = content.balance.moves
  const power = move.power ?? 0
  const contact = o.contact ?? move.damageClass === 'physical'
  const derivedRange = move.damageClass === 'special' ? b.range.long : contact ? b.range.melee : b.range.mid
  const derivedCooldown = Math.max(b.cooldown.minTicks, Math.round(b.cooldown.baseTicks + power * b.cooldown.ticksPerPower))
  return {
    id: move.id,
    type: move.type,
    damageClass: move.damageClass,
    power,
    accuracy: move.accuracy,
    contact,
    range: o.range ?? derivedRange,
    cooldownTicks: o.cooldownTicks ?? derivedCooldown,
    area: o.area ?? b.areaTargets.includes(move.target),
  }
}
