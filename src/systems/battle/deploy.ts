/** Shared checks and helpers for player deploy orders and NPC teams (mock, league, war). */
import type { ContentPack } from '../../content/load.ts'
import { battleMove, movesForSpecies } from '../../content/moves.ts'
import type { BattleKind, BattleRole, DeployOrder, FactionId, GameState } from '../../core/types.ts'
import { canBattle } from '../roster/recovery.ts'
import { maxHp } from '../roster/stats.ts'
import { inDeployZone, sameCell } from './grid.ts'
import type { BattleUnitSetup, Cell, Side } from './types.ts'

export function validateDeploy(state: GameState, faction: FactionId, units: readonly DeployOrder[], kind: BattleKind, content: ContentPack): string | null {
  const g = content.balance.battle.grids[kind]!
  const f = state.factions.find(x => x.id === faction)!
  if (units.length === 0) return 'choose at least one pokemon'
  if (units.length > g.maxUnits) return `at most ${g.maxUnits} pokemon`
  const seen = new Set<string>()
  for (const u of units) {
    const mon = f.pokemon.find(p => p.id === u.pokemonId)
    if (!mon) return `unknown pokemon "${u.pokemonId}"`
    if (seen.has(u.pokemonId)) return `pokemon "${u.pokemonId}" chosen twice`
    seen.add(u.pokemonId)
    if (!canBattle(mon, state.turn)) return `pokemon "${u.pokemonId}" cannot battle this month`
    if (!inDeployZone(u.cell, 'attacker', g)) return `cell ${u.cell.x},${u.cell.y} is outside the deploy zone`
  }
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) if (sameCell(units[i]!.cell, units[j]!.cell)) return 'two pokemon on the same cell'
  }
  return null
}

/** Long-range species default to the rear, others assault (also the UI's initial suggestion). */
export function defaultRole(species: string, content: ContentPack): BattleRole {
  const range = Math.max(0, ...movesForSpecies(content.species[species]!, content).map(id => battleMove(content.moves[id]!, content).range))
  return range >= 3 ? 'rear' : 'assault'
}

/** Owned units in a deploy order → battle setup units (current HP). Skips units that can no longer fight. */
export function ownUnits(state: GameState, faction: FactionId, units: readonly DeployOrder[]): BattleUnitSetup[] {
  const f = state.factions.find(x => x.id === faction)!
  return units.flatMap(u => {
    const mon = f.pokemon.find(p => p.id === u.pokemonId)
    if (!mon || !canBattle(mon, state.turn)) return []
    return [{ pokemonId: mon.id, species: mon.species, level: mon.level, hp: mon.hp, role: u.role, cell: u.cell, ...(f.league.champion ? { champion: true } : {}) }]
  })
}

/** NPC team at full HP, placed column by column from the side's back edge, default roles. */
export function npcUnits(members: readonly { species: string; level: number; shiny?: boolean }[], side: Side, kind: BattleKind, idPrefix: string, content: ContentPack): BattleUnitSetup[] {
  const g = content.balance.battle.grids[kind]!
  return members.map((m, i) => {
    const col = Math.floor(i / g.height)
    const cell: Cell = { x: side === 'attacker' ? col : g.width - 1 - col, y: i % g.height }
    return { pokemonId: `${idPrefix}-${i}`, species: m.species, level: m.level, hp: maxHp(content.species[m.species]!, m.level, content.balance), role: defaultRole(m.species, content), cell, ...(m.shiny ? { shiny: true } : {}) }
  })
}

/**
 * Recommended formation by role (C5): rear units on the back column, hold in the middle,
 * assault on the front; rows fill top to bottom, spilling to the next column when one is full.
 */
export function recommendFormation(members: readonly { pokemonId: string; species: string }[], side: Side, kind: BattleKind, content: ContentPack, roles: Record<string, BattleRole> = {}): DeployOrder[] {
  const g = content.balance.battle.grids[kind]!
  const rank: Record<BattleRole, number> = { rear: 0, hold: 1, assault: 2 }
  // Column 0 = back, deployColumns - 1 = front (mirrored for the defender).
  const wanted = (r: BattleRole) => Math.round((rank[r] / 2) * (g.deployColumns - 1))
  const used = new Set<string>()
  const toX = (col: number) => (side === 'attacker' ? col : g.width - 1 - col)
  return members.slice(0, g.maxUnits).map(m => {
    const role = roles[m.pokemonId] ?? defaultRole(m.species, content)
    const start = wanted(role)
    // Nearest column to the wanted one with a free row.
    const cols = Array.from({ length: g.deployColumns }, (_, c) => c).sort((a, b) => Math.abs(a - start) - Math.abs(b - start) || a - b)
    for (const col of cols) {
      for (let y = 0; y < g.height; y++) {
        const key = `${col},${y}`
        if (!used.has(key)) {
          used.add(key)
          return { pokemonId: m.pokemonId, role, cell: { x: toX(col), y } }
        }
      }
    }
    throw new Error('formation: more units than deploy cells')
  })
}
