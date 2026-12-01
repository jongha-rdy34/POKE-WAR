/** Random battle setups for benchmarks and balance checks (seeded, deterministic). */
import type { ContentPack } from '../../src/content/load.ts'
import { battleMove, movesForSpecies } from '../../src/content/moves.ts'
import { int, pick, type RngState } from '../../src/core/rng.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import type { BattleSetup, BattleSide, BattleUnitSetup, Cell, Role, Side, Tactic } from '../../src/systems/battle/types.ts'
import { computeStats } from '../../src/systems/roster/stats.ts'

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

export interface BenchResult {
  battles: number
  msAvg: number
  msMax: number
  timeLimitRate: number
  avgTicks: number
  attackerWinRate: number
}

export function bench(content: ContentPack, rng0: RngState, kind: BattleSetup['kind'], n: number): BenchResult {
  const pool = speciesPool(content, 'any')
  let rng = rng0
  const ms: number[] = []
  let timeLimit = 0
  let ticks = 0
  let attackerWins = 0
  for (let i = 0; i < n; i++) {
    const r = randomSetup(rng, content, kind, pool, pool)
    const t0 = performance.now()
    const out = simulateBattle(r.setup, r.rng, content)
    ms.push(performance.now() - t0)
    rng = out.rng
    if (out.log.result.reason === 'time-limit') timeLimit++
    if (out.log.result.winner === 'attacker') attackerWins++
    ticks += out.log.result.ticks
  }
  return {
    battles: n,
    msAvg: ms.reduce((a, b) => a + b, 0) / n,
    msMax: Math.max(...ms),
    timeLimitRate: timeLimit / n,
    avgTicks: ticks / n,
    attackerWinRate: attackerWins / n,
  }
}

/** Physical-only vs special-only armies; sides alternate so the defender tie-break cancels out. */
export function physicalVsSpecial(content: ContentPack, rng0: RngState, n: number): { physicalWinRate: number; physicalSpecies: number; specialSpecies: number } {
  const phys = speciesPool(content, 'physical')
  const spec = speciesPool(content, 'special')
  let rng = rng0
  let physWins = 0
  for (let i = 0; i < n; i++) {
    const physAttacks = i % 2 === 0
    const r = randomSetup(rng, content, 'war', physAttacks ? phys : spec, physAttacks ? spec : phys)
    const out = simulateBattle(r.setup, r.rng, content)
    rng = out.rng
    const winner = out.log.result.winner
    if ((winner === 'attacker') === physAttacks) physWins++
  }
  return { physicalWinRate: physWins / n, physicalSpecies: phys.length, specialSpecies: spec.length }
}
