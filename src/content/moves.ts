/**
 * Representative-move rules (SPEC 기술, SPEC-battle.md §대표 기술).
 * A species knows its primary type's move for its table stage, plus its secondary type's move for
 * the same stage, all from one damage class (SPEC-delta-playtest2 E): physical when base Attack ≥
 * Sp. Atk (a tie is physical), else special. Species overrides replace both.
 */
import type { ContentPack } from './load.ts'
import type { LegendMoveDef, Move, MoveShape, PokemonType, Species } from './schema.ts'

type Stage = 1 | 2 | 3

/** Which column of moves-by-type a species uses. */
export function tableStage(stage: Stage, maxStage: Stage): Stage {
  if (maxStage === 1) return 3 // does not evolve → final table
  if (maxStage === 2) return stage === 1 ? 1 : 3 // two-stage line → 1, then final
  return stage
}

type MoveTables = Pick<ContentPack, 'movesByType' | 'moveOverrides' | 'balance'>
export type MoveClass = 'physical' | 'special'

/** SPEC-delta-playtest2 E: one class per species — physical if base Attack ≥ Sp. Atk, else special. */
export function attackStyle(species: Species): MoveClass {
  const { attack, spAttack } = species.baseStats
  return attack >= spAttack ? 'physical' : 'special'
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
  const cls = attackStyle(species)
  const out = species.types.map(t => pickTableMove(content, t, cls, stage)).filter((id): id is string => id !== undefined)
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
  /** Legend signature move effects (phase 12); null for every ordinary move. */
  effect: MoveEffect | null
}

/** What a legend move does beyond a single hit (design 10 B-4). */
export interface MoveEffect {
  name: string
  shape: MoveShape
  hpPower?: number
  rush?: { pierce: boolean; to: 'target' | 'rearmost' }
  ignoreTypes?: boolean
  invulnerableTicks?: number
  vanishTicks?: number
  channel?: { hits: number; interval: number }
  delayTicks?: number
  stun?: { ticks: number }
  taunt?: { ticks: number }
  statuses: { kind: 'buff' | 'debuff'; stat: 'dealt' | 'taken'; value: number; ticks: number; to: 'hits' | 'self' | 'allies' }[]
  heal?: { percent: number; to: 'self' | 'allies' | 'lowest-ally' | 'all-allies' }
}

/** "inf" reach in tiles (larger than any grid). */
export const INF_RANGE = 99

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
    effect: null,
  }
}

/**
 * A legend signature move as a battle move (phase 12 L3). Cooldown: the usual formula from power and
 * reach (a status move counts as power 0) unless the data sets one. Range null: the shape decides
 * (self-centred and front shapes need no target in reach).
 */
export function legendBattleMove(def: LegendMoveDef, content: Pick<ContentPack, 'balance'>): BattleMove {
  const b = content.balance.moves
  const power = def.power ?? 0
  const range = def.range === 'inf' ? INF_RANGE : def.range ?? 0
  const band = range <= b.range.melee ? 'melee' : range <= b.range.mid ? 'mid' : 'long'
  const derived = Math.max(b.cooldown.minTicks, Math.round((b.cooldown.baseTicks + power * b.cooldown.ticksPerPower) * b.cooldown.bandFactor[band]))
  const effect: MoveEffect = { name: def.name, shape: def.shape, statuses: def.statuses ?? [] }
  if (def.stun) effect.stun = def.stun
  if (def.taunt) effect.taunt = def.taunt
  if (def.heal) effect.heal = def.heal
  if (def.hpPower !== undefined) effect.hpPower = def.hpPower
  if (def.rush) effect.rush = { pierce: def.rush.pierce, to: def.rush.to ?? 'target' }
  if (def.ignoreTypes) effect.ignoreTypes = true
  if (def.invulnerableTicks !== undefined) effect.invulnerableTicks = def.invulnerableTicks
  if (def.vanishTicks !== undefined) effect.vanishTicks = def.vanishTicks
  if (def.channel) effect.channel = def.channel
  if (def.delayTicks !== undefined) effect.delayTicks = def.delayTicks
  return {
    id: def.id,
    type: def.type,
    damageClass: def.class === 'status' ? 'status' : def.class,
    power,
    accuracy: def.accuracy,
    contact: def.class === 'physical',
    range,
    cooldownTicks: def.cooldownTicks ?? derived,
    area: false,
    dash: false,
    effect,
  }
}

/** Battle moves of a species: legend signature moves (phase 12) when it has them, else its usual moves. */
export function battleMovesFor(species: Species, content: Pick<ContentPack, 'moves' | 'movesByType' | 'moveOverrides' | 'balance' | 'legendMoves'>, champion = false): BattleMove[] {
  const legend = content.legendMoves[species.id]
  if (legend) return legend.map(m => ('ref' in m ? battleMove(content.moves[m.ref]!, content) : legendBattleMove(m, content)))
  return movesForSpecies(species, content, champion).map(id => battleMove(content.moves[id]!, content))
}

/** Name, type and battle form of any move id, ordinary or legend (phase 12 L5), or null. */
export function moveView(id: string, content: Pick<ContentPack, 'moves' | 'moveOverrides' | 'balance' | 'legendMoves'>): { name: string; type: PokemonType; battle: BattleMove } | null {
  const m = content.moves[id]
  if (m) return { name: m.name.ko, type: m.type, battle: battleMove(m, content) }
  for (const list of Object.values(content.legendMoves)) {
    for (const d of list) if (!('ref' in d) && d.id === id) return { name: d.name, type: d.type, battle: legendBattleMove(d, content) }
  }
  return null
}

/** Tiles a move effectively reaches: self-centred and front shapes have no `range` (phase 12). */
export function reachOf(move: BattleMove): number {
  const sh = move.effect?.shape
  if (sh?.kind === 'self-square') return Math.max(1, Math.floor(sh.size / 2))
  if (sh?.kind === 'front-rect') return sh.length
  return move.range
}
