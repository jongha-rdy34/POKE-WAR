/** Random battle setups (seeded, deterministic) for the bench, debug screens and tests. */
import type { ContentPack } from '../../content/load.ts'
import { battleMove, movesForSpecies } from '../../content/moves.ts'
import { int, pick, type RngState } from '../../core/rng.ts'
import { computeStats } from '../roster/stats.ts'
import type { BattleSetup, BattleSide, BattleUnitSetup, Cell, Role, Side, Tactic } from './types.ts'

const ROLES: Role[] = ['assault', 'hold', 'rear']
const TACTICS: Tactic[] = ['aggressive', 'defensive', 'type-advantage', 'preserve']

export type Pool = 'any' | 'physical' | 'special'

export function speciesPool(content: ContentPack, pool: Pool): string[] {
  return Object.values(content.species)
    .filter(s => !s.isLegendary && !s.isMythical)
    .filter(s => {
      if (pool === 'any') return true
      const classes = movesForSpecies(s, content).map(id => battleMove(content.moves[id]!, content).damageClass)
      return classes.length > 0 && classes.every(c => c === pool)
    })
    .map(s => s.id)
}

function randomSide(rng: RngState, content: ContentPack, side: Side, kind: BattleSetup['kind'], species: string[], n: number): { side: BattleSide; rng: RngState } {
  const g = content.balance.battle.grids[kind]!
  const cells: Cell[] = []
  for (let x = 0; x < g.deployColumns; x++) for (let y = 0; y < g.height; y++) cells.push({ x: side === 'attacker' ? x : g.width - 1 - x, y })
  let r = rng
  const units: BattleUnitSetup[] = []
  for (let i = 0; i < n; i++) {
    const sp = pick(r, species); r = sp.rng
    const lv = int(r, 30, 50); r = lv.rng
    const role = pick(r, ROLES); r = role.rng
    const ci = int(r, 0, cells.length - 1); r = ci.rng
    const cell = cells.splice(ci.value, 1)[0]!
    const hp = computeStats(content.species[sp.value]!, lv.value, content.balance).hp
    units.push({ pokemonId: `${side}-${i}`, species: sp.value, level: lv.value, hp, role: role.value, cell })
  }
  const tactic = pick(r, TACTICS); r = tactic.rng
  return { rng: r, side: { faction: null, commander: null, tactic: tactic.value, modifiers: { damageDealt: 1, damageTaken: 1 }, units } }
}

export function randomSetup(rng: RngState, content: ContentPack, kind: BattleSetup['kind'], a: string[], d: string[]): { setup: BattleSetup; rng: RngState } {
  const n = content.balance.battle.grids[kind]!.maxUnits
  const att = randomSide(rng, content, 'attacker', kind, a, n)
  const def = randomSide(att.rng, content, 'defender', kind, d, n)
  return { rng: def.rng, setup: { kind, attacker: att.side, defender: def.side } }
}

