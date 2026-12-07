/**
 * Battle contract (module `battle`, spec/SPEC-battle.md). battle-view only reads BattleLog.
 * Plain JSON data: setups and logs can be saved, replayed and used as test fixtures.
 */
import type { BattleKind, BattleRole, BattleSideId, BattleTactic, FactionId, GridCell, TrainerId } from '../../core/types.ts'

export type { BattleKind }
export type Side = BattleSideId
export type Role = BattleRole // 돌격 / 유지 / 후방
export type Tactic = BattleTactic // 공격적 / 방어적 / 상성 우선 / 체력 보존
/** Grid cell. x = column (0 = attacker back edge), y = row. */
export type Cell = GridCell

export interface BattleUnitSetup {
  /** PokemonInstance id for owned pokemon; generated id (e.g. `gym-3`) for NPC teams. */
  pokemonId: string
  species: string
  level: number
  /** Current HP at battle start (persistent HP). */
  hp: number
  role: Role
  /** Must be a deploy cell of the unit's side (see SPEC-battle §격자). */
  cell: Cell
  /** Display only: shiny sprite (no stat change). */
  shiny?: boolean
  /** Owner faction is champion: champion-only moves replace the species' moves (partner Pikachu). */
  champion?: boolean
}

export interface BattleSide {
  /** null for NPC sides (gym leaders, wild uprisings, special bosses). */
  faction: FactionId | null
  commander: TrainerId | null
  tactic: Tactic
  /** Multipliers from the commander, region traits and buildings, resolved by the caller. */
  modifiers: {
    damageDealt: number
    damageTaken: number
    /** Per-type extra power, e.g. { water: 0.1 } for Archie. */
    typePower?: Partial<Record<string, number>>
  }
  units: BattleUnitSetup[]
}

export interface BattleSetup {
  kind: BattleKind
  /** Grid size and deploy columns come from balance.battle.grids[kind]. */
  attacker: BattleSide
  defender: BattleSide
}

/** Stable per-battle unit index: attacker units 0..n-1, then defender units. */
export type UnitIndex = number

export type StatusKind = 'vanish' | 'stun' | 'buff' | 'debuff' | 'taunt' | 'invulnerable'

export type BattleEvent =
  | { tick: number; type: 'move'; unit: UnitIndex; from: Cell; to: Cell }
  /** Dash move (Volt Tackle): straight to a cell next to the target, ignoring movement limits. */
  | { tick: number; type: 'dash'; unit: UnitIndex; from: Cell; to: Cell; target: UnitIndex }
  /** `shape` and `cells` only for legend moves with a shape (phase 12 L3): the cells it covers, for the floor marker. */
  | { tick: number; type: 'use-move'; unit: UnitIndex; move: string; target: UnitIndex; area: boolean; shape?: string; cells?: Cell[] }
  /** P8: a held move (laser, storm) hitting from `fromTick` to `toTick`; the user does nothing else meanwhile. */
  | { tick: number; type: 'channel'; unit: UnitIndex; cells: Cell[]; fromTick: number; toTick: number }
  /** P8: cells marked now and hit at `hitTick` (Future Sight). */
  | { tick: number; type: 'delayed'; unit: UnitIndex; cells: Cell[]; hitTick: number }
  /** P7: reappears elsewhere (Shadow Force). */
  | { tick: number; type: 'teleport'; unit: UnitIndex; from: Cell; to: Cell }
  /** A state on a unit until `untilTick` (vanish in L3; stun, buff, debuff, taunt in L4). `value`: the effect size (e.g. −0.2), 0 when none. */
  | { tick: number; type: 'status'; unit: UnitIndex; target: UnitIndex; kind: StatusKind; value: number; untilTick: number; stat?: 'dealt' | 'taken' }
  | { tick: number; type: 'status-end'; unit: UnitIndex; target: UnitIndex; kind: StatusKind }
  /** P4: HP restored (capped at max HP). */
  | { tick: number; type: 'heal'; unit: UnitIndex; target: UnitIndex; amount: number; hpAfter: number }
  | { tick: number; type: 'miss'; unit: UnitIndex; target: UnitIndex }
  | { tick: number; type: 'damage'; unit: UnitIndex; target: UnitIndex; amount: number; hpAfter: number; effectiveness: number }
  /** `by` = the unit that landed the knock-out (exp goes to it, SPEC-delta-balance-capture §1). */
  | { tick: number; type: 'faint'; unit: UnitIndex; by: UnitIndex }
  | { tick: number; type: 'withdraw'; unit: UnitIndex }

export interface BattleUnitSummary {
  unit: UnitIndex
  side: Side
  pokemonId: string
  species: string
  level: number
  maxHp: number
  hpStart: number
  hpEnd: number
  start: Cell
  fainted: boolean
  withdrawn: boolean
  moves: string[]
  /** Display only: shiny sprite. */
  shiny?: boolean
}

export type BattleEndReason = 'wipeout' | 'time-limit'

export interface BattleLog {
  kind: BattleKind
  grid: { width: number; height: number }
  ticksPerSecond: number
  units: BattleUnitSummary[]
  /** Sorted by tick, then by action order within the tick. */
  events: BattleEvent[]
  result: {
    winner: Side
    reason: BattleEndReason
    ticks: number
  }
}
