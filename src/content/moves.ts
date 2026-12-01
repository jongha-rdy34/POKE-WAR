/**
 * Representative-move rules (SPEC 기술, SPEC-battle.md §대표 기술).
 * A species knows its primary type's move for its table stage, plus its
 * secondary type's move for the same stage. Species overrides replace both.
 */
import type { ContentPack } from './load.ts'
import type { Balance, Move, PokemonType, Species } from './schema.ts'

type Stage = 1 | 2 | 3

/** Which column of moves-by-type a species uses. */
export function tableStage(stage: Stage, maxStage: Stage): Stage {
  if (maxStage === 1) return 3 // does not evolve → final table
  if (maxStage === 2) return stage === 1 ? 1 : 3 // two-stage line → 1, then final
  return stage
}

type MoveTables = Pick<ContentPack, 'movesByType' | 'moveOverrides' | 'balance'>
export type MoveClass = 'physical' | 'special'
export type AttackStyle = MoveClass | 'mixed'

/** SPEC-delta-balance-capture §4: style from base Attack vs Sp. Atk. */
export function attackStyle(species: Species, balance: Balance): AttackStyle {
  const { attack, spAttack } = species.baseStats
  const r = balance.moves.styleRatio
  if (attack >= spAttack * r) return 'physical'
  if (spAttack >= attack * r) return 'special'
  return 'mixed'
}

/**
 * Move for one type/class/stage. Empty cell → nearest stage of the same class (lower stage first);
 * class row empty → the other class, same search (SPEC-battle §9).
 */
export function pickTableMove(tables: Pick<ContentPack, 'movesByType'>, type: PokemonType, cls: MoveClass, stage: Stage): string | undefined {
  const row = tables.movesByType[type]
  if (!row) return undefined
  const order = [stage, stage - 1, stage + 1, stage - 2, stage + 2].filter(s => s >= 1 && s <= 3)
  for (const c of [cls, cls === 'physical' ? 'special' : 'physical'] as const) {
    for (const s of order) {
      const id = row[c][s - 1]
      if (id) return id
    }
  }
  return undefined
}

export function movesForSpecies(species: Species, content: MoveTables, champion = false): string[] {
  const championMoves = champion ? content.moveOverrides.championSpecies?.[species.id] : undefined
  if (championMoves) return [...championMoves]
  const override = content.moveOverrides.species[species.id]
  if (override) return [...override]
  const stage = tableStage(species.evolution.stage, species.evolution.maxStage)
  const style = attackStyle(species, content.balance)
  const primary: MoveClass = style === 'mixed' ? (species.baseStats.attack >= species.baseStats.spAttack ? 'physical' : 'special') : style
  const secondary: MoveClass = style === 'mixed' ? (primary === 'physical' ? 'special' : 'physical') : style
  const out = species.types.map((t, i) => pickTableMove(content, t, i === 0 ? primary : secondary, stage)).filter((id): id is string => id !== undefined)
  return [...new Set(out)]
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
  /** Dashes next to the target from any distance; invulnerable until the hit. */
  dash: boolean
}

export function battleMove(move: Move, content: Pick<ContentPack, 'moveOverrides' | 'balance'>): BattleMove {
  const o = content.moveOverrides.moves[move.id] ?? {}
  const b = content.balance.moves
  const power = move.power ?? 0
  const contact = o.contact ?? move.damageClass === 'physical'
  const derivedRange = move.damageClass === 'special' ? b.range.long : contact ? b.range.melee : b.range.mid
  const range = o.range ?? derivedRange
  const band = range <= b.range.melee ? 'melee' : range <= b.range.mid ? 'mid' : 'long'
  const derivedCooldown = Math.max(b.cooldown.minTicks, Math.round((b.cooldown.baseTicks + power * b.cooldown.ticksPerPower) * b.cooldown.bandFactor[band]))
  return {
    id: move.id,
    type: move.type,
    damageClass: move.damageClass,
    power,
    accuracy: move.accuracy,
    contact,
    range,
    cooldownTicks: o.cooldownTicks ?? Math.max(1, Math.round(derivedCooldown * (o.cooldownFactor ?? 1))),
    area: o.area ?? b.areaTargets.includes(move.target),
    dash: o.dash ?? false,
  }
}
