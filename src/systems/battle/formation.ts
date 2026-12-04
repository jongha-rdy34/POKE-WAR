/**
 * Formation rules (plan-phase6 A4, user rule) shared by the AI, the player's "추천 배치" and
 * defending squads:
 *  - front (전열): melee and sturdy, two or more when the team has at least three members
 *  - mid (중열): fast melee skirmishers, or ranged support
 *  - back (후열): the team's main ranged damage dealers
 * Role follows the row (balance.battle.formationRoles): front assault, mid melee assault, mid ranged
 * hold, back rear (head decision during 6B: a holding melee skirmisher never reaches the enemy).
 * Columns: back = the side's back edge, front = its deploy front, mid = between (with two deploy
 * columns mid shares the front column). A full column spills to the next column in priority order.
 * Deterministic: ties break on pokemon id.
 */
import type { ContentPack } from '../../content/load.ts'
import { battleMove, movesForSpecies } from '../../content/moves.ts'
import type { FormationRow } from '../../content/schema.ts'
import type { BattleKind, BattleRole, DeployOrder } from '../../core/types.ts'
import type { Side } from './types.ts'

export const ROLE_ROW: Record<BattleRole, FormationRow> = { assault: 'front', hold: 'mid', rear: 'back' }

/** Role of a member standing in `row` (balance.battle.formationRoles; mid splits by reach). */
export function rowRole(row: FormationRow, species: string, content: ContentPack): BattleRole {
  const R = content.balance.battle.formationRoles
  if (row === 'front') return R.front
  if (row === 'back') return R.back
  return speciesProfile(species, content).ranged ? R.midRanged : R.midMelee
}

export interface SpeciesProfile {
  /** Longest reach among its battle moves. */
  reach: number
  ranged: boolean
  /** Base hp × average base defenses. */
  bulk: number
  /** Better of the base attack stats. */
  offense: number
  speed: number
}

export function speciesProfile(species: string, content: ContentPack): SpeciesProfile {
  const sp = content.species[species]!
  const reach = Math.max(0, ...movesForSpecies(sp, content).map(id => battleMove(content.moves[id]!, content).range))
  const b = sp.baseStats
  return {
    reach,
    // Long reach = special attackers (the back line); mid-range physical hitters (rock slide, earthquake) fight up front.
    ranged: reach >= content.balance.moves.range.long,
    bulk: b.hp * ((b.defense + b.spDefense) / 2),
    offense: Math.max(b.attack, b.spAttack),
    speed: b.speed,
  }
}

/** Grid column (0 = back edge, deployColumns − 1 = front) of a row. */
export function rowColumn(row: FormationRow, deployColumns: number): number {
  if (row === 'back') return 0
  if (row === 'front') return deployColumns - 1
  return deployColumns >= 3 ? Math.floor((deployColumns - 1) / 2) : deployColumns - 1
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Rows chosen by the A4 rule for a team (no player choices). */
export function assignRows(members: readonly { pokemonId: string; species: string }[], content: ContentPack): Record<string, FormationRow> {
  const prof = new Map(members.map(m => [m.pokemonId, speciesProfile(m.species, content)]))
  const p = (id: string) => prof.get(id)!
  const n = members.length
  const ids = members.map(m => m.pokemonId)
  const melee = ids.filter(id => !p(id).ranged).sort((a, b) => p(b).bulk - p(a).bulk || byId(a, b))
  const ranged = ids.filter(id => p(id).ranged).sort((a, b) => p(b).offense - p(a).offense || byId(a, b))
  const out: Record<string, FormationRow> = {}
  const frontWanted = Math.max(Math.min(2, n), Math.ceil(n / 3))
  const backWanted = Math.ceil(n / 3)
  // Front: sturdiest melee first; a team short of melee lends its sturdiest ranged members.
  const front = melee.slice(0, frontWanted)
  if (front.length < Math.min(2, n)) {
    const lend = ranged.slice().sort((a, b) => p(b).bulk - p(a).bulk || byId(a, b)).slice(0, Math.min(2, n) - front.length)
    front.push(...lend)
  }
  for (const id of front) out[id] = 'front'
  // Back: hardest-hitting ranged members not already lent to the front.
  for (const id of ranged.filter(id => !out[id]).slice(0, backWanted)) out[id] = 'back'
  // Mid: the rest (fast melee skirmishers, ranged support).
  for (const id of ids) out[id] ??= 'mid'
  return out
}

/**
 * Roles matched to the opponent (SPEC-delta-playtest4 X4): against a mostly melee team the rear
 * line holds instead (rear takes more damage and melee reaches it); against a mostly ranged team
 * the holding line goes in as assault (assault takes less damage while it closes in). Members the
 * player pinned keep their role.
 */
export function counterRoles(team: readonly { pokemonId: string; species: string }[], opponents: readonly string[], content: ContentPack, base: Partial<Record<string, BattleRole>> = {}): Partial<Record<string, BattleRole>> {
  if (!opponents.length) return base
  const melee = opponents.filter(sp => !speciesProfile(sp, content).ranged).length / opponents.length
  const auto = assignRows(team, content)
  const out: Partial<Record<string, BattleRole>> = { ...base }
  for (const m of team) {
    if (base[m.pokemonId]) continue
    const role = rowRole(auto[m.pokemonId]!, m.species, content)
    if (melee >= 0.6 && role === 'rear') out[m.pokemonId] = 'hold'
    else if (melee <= 0.4 && role === 'hold') out[m.pokemonId] = 'assault'
  }
  return out
}

/**
 * Deploy orders for a team. `roles` (player choices) pin a member's row via its role; others
 * follow the A4 rule. Members beyond the grid's maxUnits are dropped.
 */
export function planFormation(members: readonly { pokemonId: string; species: string }[], side: Side, kind: BattleKind, content: ContentPack, roles: Partial<Record<string, BattleRole>> = {}): DeployOrder[] {
  const g = content.balance.battle.grids[kind]!
  const team = members.slice(0, g.maxUnits)
  const auto = assignRows(team, content)
  const rowOf = (id: string): FormationRow => (roles[id] ? ROLE_ROW[roles[id]] : auto[id]!)
  const used = new Set<string>()
  const toX = (col: number) => (side === 'attacker' ? col : g.width - 1 - col)
  // Rows fill from the centre outward so a short line stands in the middle of the field.
  const yOrder = Array.from({ length: g.height }, (_, y) => y).sort((a, b) => Math.abs(2 * a - (g.height - 1)) - Math.abs(2 * b - (g.height - 1)) || a - b)
  const spill: Record<FormationRow, FormationRow[]> = { front: ['front', 'mid', 'back'], mid: ['mid', 'front', 'back'], back: ['back', 'mid', 'front'] }
  return team.map(m => {
    const row = rowOf(m.pokemonId)
    const role = roles[m.pokemonId] ?? rowRole(row, m.species, content)
    for (const r of spill[row]) {
      const col = rowColumn(r, g.deployColumns)
      const y = yOrder.find(k => !used.has(`${col},${k}`))
      if (y === undefined) continue
      used.add(`${col},${y}`)
      return { pokemonId: m.pokemonId, role, cell: { x: toX(col), y } }
    }
    throw new Error('formation: more units than deploy cells')
  })
}
