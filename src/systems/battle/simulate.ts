/**
 * Grid tick battle engine (spec/SPEC-battle.md). Pure and deterministic:
 * simulateBattle(setup, rng, content) → { log, rng }. Knows nothing about GameState.
 */
import type { ContentPack } from '../../content/load.ts'
import { battleMove, movesForSpecies, type BattleMove } from '../../content/moves.ts'
import type { PokemonType } from '../../content/schema.ts'
import { chance, type RngState } from '../../core/rng.ts'
import { computeStats, type Stats } from '../roster/stats.ts'
import { computeDamage, damageRoll } from './damage.ts'
import { backEdge, chooseStep, distance, inDeployZone, sameCell, type GridSpec } from './grid.ts'
import { nearest, pickMove, pickTarget, type ChooserView, type TargetView } from './targeting.ts'
import type { BattleEvent, BattleLog, BattleSetup, BattleSide, Cell, Role, Side } from './types.ts'

interface Unit {
  idx: number
  side: Side
  pokemonId: string
  species: string
  types: readonly PokemonType[]
  level: number
  stats: Stats
  maxHp: number
  hpStart: number
  hp: number
  start: Cell
  cell: Cell
  prev: Cell | null
  role: Role
  moves: BattleMove[]
  /** Tick at which each move is ready again. */
  moveReady: number[]
  /** Tiles per move action, from the base-speed band (SPEC-delta §3). */
  tiles: number
  nextStep: number
  onField: boolean
  fainted: boolean
  withdrawn: boolean
  shiny: boolean
}

/** Range band of a move by its reach (SPEC-delta §2): melee ≤ range.melee < mid ≤ range.mid < long. */
export function rangeBand(range: number, content: ContentPack): 'melee' | 'mid' | 'long' {
  const r = content.balance.moves.range
  return range <= r.melee ? 'melee' : range <= r.mid ? 'mid' : 'long'
}

/** Tiles per move action from the base speed stat (SPEC-delta §3). */
export function tilesForSpeed(baseSpeed: number, content: ContentPack): number {
  let tiles = 1
  for (const band of content.balance.battle.movement.speedBands) if (baseSpeed >= band.minSpeed) tiles = band.tiles
  return tiles
}

export class BattleSetupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BattleSetupError'
  }
}

export function simulateBattle(setup: BattleSetup, rng0: RngState, content: ContentPack): { log: BattleLog; rng: RngState } {
  const B = content.balance.battle
  const grid: GridSpec = B.grids[setup.kind]!
  const tickLimit = B.grids[setup.kind]!.tickLimit
  const sides: Record<Side, BattleSide> = { attacker: setup.attacker, defender: setup.defender }
  const units = buildUnits(setup, grid, content)
  const events: BattleEvent[] = []
  let rng = rng0

  const occupied = (c: Cell) => units.some(u => u.onField && sameCell(u.cell, c))
  const inBounds = (c: Cell) => c.x >= 0 && c.y >= 0 && c.x < grid.width && c.y < grid.height
  const isFree = (c: Cell) => inBounds(c) && !occupied(c)
  const enemiesOf = (u: Unit) => units.filter(e => e.onField && e.side !== u.side)
  const view = (u: Unit): TargetView => ({ idx: u.idx, cell: u.cell, hp: u.hp, maxHp: u.maxHp, types: u.types })
  const chooser = (u: Unit): ChooserView => ({ cell: u.cell, role: u.role, types: u.types, moves: u.moves, stab: B.stab })
  const maxRange = (u: Unit) => Math.max(0, ...u.moves.map(m => m.range))
  const sideAlive = (s: Side) => units.some(u => u.onField && u.side === s)
  // Action order: speed desc, attacker before defender, then setup order (SPEC-battle §2).
  const order = [...units].sort((a, b) => b.stats.speed - a.stats.speed || (a.side === b.side ? a.idx - b.idx : a.side === 'attacker' ? -1 : 1))

  function step(u: Unit, tick: number, to: Cell) {
    events.push({ tick, type: 'move', unit: u.idx, from: u.cell, to })
    u.prev = u.cell
    u.cell = to
  }

  /** One move action: up to `u.tiles` single-tile steps (one log event each); `done` stops early. */
  function travel(u: Unit, tick: number, next: () => Cell | null, done: () => boolean = () => false) {
    let moved = false
    for (let i = 0; i < u.tiles && !done(); i++) {
      const to = next()
      if (!to) break
      step(u, tick, to)
      moved = true
    }
    if (moved) u.nextStep = tick + B.movement.stepTicks
  }

  function attack(u: Unit, tick: number, move: BattleMove, target: Unit) {
    const mi = u.moves.indexOf(move)
    u.moveReady[mi] = tick + move.cooldownTicks
    events.push({ tick, type: 'use-move', unit: u.idx, move: move.id, target: target.idx, area: move.area })
    const hits = move.area
      ? [target, ...enemiesOf(u).filter(e => e !== target && distance(e.cell, target.cell) <= B.areaRadius)]
      : [target]
    const areaMult = hits.length > 1 ? B.areaMultiplier : 1
    const mine = sides[u.side]
    for (const t of hits) {
      if (B.useAccuracy && move.accuracy !== null) {
        const roll = chance(rng, move.accuracy / 100)
        rng = roll.rng
        if (!roll.value) {
          events.push({ tick, type: 'miss', unit: u.idx, target: t.idx })
          continue
        }
      }
      const theirs = sides[t.side]
      const modifier =
        B.roles[u.role]!.dealt * B.tactics[mine.tactic]!.dealt * mine.modifiers.damageDealt * (1 + (mine.modifiers.typePower?.[move.type] ?? 0)) *
        B.roles[t.role]!.taken * B.tactics[theirs.tactic]!.taken * theirs.modifiers.damageTaken * areaMult * B.damageScale *
        B.rangeBand[rangeBand(move.range, content)]
      const roll = damageRoll(rng, B.rollMin)
      rng = roll.rng
      const dmg = computeDamage({
        level: u.level, attackerTypes: u.types, attackerStats: u.stats,
        defenderTypes: t.types, defenderStats: t.stats, move, modifier, roll: roll.value, stab: B.stab,
      })
      t.hp = Math.max(0, t.hp - dmg.amount)
      events.push({ tick, type: 'damage', unit: u.idx, target: t.idx, amount: dmg.amount, hpAfter: t.hp, effectiveness: dmg.effectiveness })
      if (t.hp === 0) {
        t.onField = false
        t.fainted = true
        events.push({ tick, type: 'faint', unit: t.idx, by: u.idx })
      }
    }
  }

  function act(u: Unit, tick: number) {
    const side = sides[u.side]
    const enemies = enemiesOf(u)
    if (enemies.length === 0) return

    // 1. Preserve tactic: below the HP threshold fall back to the back edge and withdraw there,
    //    still striking an enemy in reach on the way (SPEC-delta-playtest4 X4: retreating is not idling).
    if (side.tactic === 'preserve' && u.hp < u.maxHp * B.preserveHpThreshold) {
      if (u.cell.x === backEdge(u.side, grid)) {
        u.onField = false
        u.withdrawn = true
        events.push({ tick, type: 'withdraw', unit: u.idx })
        return
      }
      const inReach = enemies.filter(e => u.moves.some((m, i) => u.moveReady[i]! <= tick && !m.dash && distance(u.cell, e.cell) <= m.range))
      const shot = pickTarget(chooser(u), inReach.map(view), false)
      if (shot) {
        const t = units[shot.idx]!
        const move = pickMove(chooser(u), u.moves.filter((_, i) => u.moveReady[i]! <= tick), view(t))
        if (move) {
          attack(u, tick, move, t)
          return
        }
      }
      if (u.nextStep <= tick) {
        const edge = backEdge(u.side, grid)
        travel(u, tick, () => chooseStep({ from: u.cell, side: u.side, goal: { x: edge, y: u.cell.y }, prev: u.prev, isFree }), () => u.cell.x === edge)
      }
      return
    }

    // 2. Attack with a ready move that reaches a target.
    const ready = u.moves.filter((_, i) => u.moveReady[i]! <= tick)
    // 2a. Dash move (Volt Tackle): from any distance, straight next to the target, then hit.
    const dash = ready.find(m => m.dash)
    if (dash) {
      const landing = (e: Unit): Cell | null => {
        const around = [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }]
          .map(d => ({ x: e.cell.x + d.x, y: e.cell.y + d.y })).filter(isFree)
        around.sort((a, b) => distance(u.cell, a) - distance(u.cell, b) || a.y - b.y || a.x - b.x)
        return around[0] ?? null
      }
      const adjacent = enemies.filter(e => distance(u.cell, e.cell) <= dash.range)
      const pool = adjacent.length ? adjacent : enemies.filter(e => landing(e) !== null)
      const picked = pickTarget(chooser(u), pool.map(view), side.tactic === 'type-advantage')
      if (picked) {
        const t = units[picked.idx]!
        if (distance(u.cell, t.cell) > dash.range) {
          const to = landing(t)!
          events.push({ tick, type: 'dash', unit: u.idx, from: u.cell, to, target: t.idx })
          u.cell = to
          u.prev = null
        }
        // The dash and the hit are one action, so nothing can strike the dasher in between
        // (SPEC-delta-partner-moves §3 "무적" holds by construction; Codex review CX2).
        attack(u, tick, dash, t)
        return
      }
    }
    const reachable = enemies.filter(e => ready.some(m => distance(u.cell, e.cell) <= m.range))
    const target = pickTarget(chooser(u), reachable.map(view), side.tactic === 'type-advantage')
    if (target) {
      const t = units[target.idx]!
      const move = pickMove(chooser(u), ready, view(t))
      if (move) {
        attack(u, tick, move, t)
        return
      }
    }

    // 3. Move: only when no enemy is within any of its move ranges.
    if (u.nextStep > tick || u.moves.length === 0) return
    const range = maxRange(u)
    const closest = nearest(u.cell, enemies.map(view))!
    if (distance(u.cell, closest.cell) <= range) {
      // Rear units with reach ≥ 2 step back from an adjacent enemy.
      if (u.role === 'rear' && range >= 2 && distance(u.cell, closest.cell) <= 1) {
        const to = chooseStep({ from: u.cell, side: u.side, goal: closest.cell, prev: u.prev, isFree, away: true })
        if (to) {
          step(u, tick, to)
          u.nextStep = tick + B.movement.stepTicks
        }
      }
      return
    }
    const limit = u.role === 'hold'
      ? (c: Cell) => (u.side === 'attacker' ? c.x <= grid.deployColumns - 1 + B.holdAdvance : c.x >= grid.width - grid.deployColumns - B.holdAdvance)
      : undefined
    const inRange = () => {
      const c = nearest(u.cell, enemiesOf(u).map(view))
      return !c || distance(u.cell, c.cell) <= range
    }
    travel(u, tick, () => {
      const goal = nearest(u.cell, enemiesOf(u).map(view))!.cell
      return chooseStep({ from: u.cell, side: u.side, goal, prev: u.prev, isFree, ...(limit ? { allowed: limit } : {}) })
    }, inRange)
  }

  let tick = 1
  let reason: 'wipeout' | 'time-limit' = 'time-limit'
  outer: for (; tick <= tickLimit; tick++) {
    for (const u of order) {
      if (!u.onField) continue
      act(u, tick)
      if (!sideAlive('attacker') || !sideAlive('defender')) {
        reason = 'wipeout'
        break outer
      }
    }
  }
  const ticks = Math.min(tick, tickLimit)

  let winner: Side
  if (reason === 'wipeout') {
    winner = sideAlive('attacker') && !sideAlive('defender') ? 'attacker' : 'defender'
  } else {
    const ratio = (s: Side) => {
      const us = units.filter(u => u.side === s)
      return us.reduce((a, u) => a + u.hp, 0) / us.reduce((a, u) => a + u.maxHp, 0)
    }
    winner = ratio('attacker') > ratio('defender') ? 'attacker' : 'defender'
  }

  return {
    rng,
    log: {
      kind: setup.kind,
      grid: { width: grid.width, height: grid.height },
      ticksPerSecond: B.ticksPerSecond,
      units: units.map(u => ({
        unit: u.idx, side: u.side, pokemonId: u.pokemonId, species: u.species, level: u.level, maxHp: u.maxHp,
        hpStart: u.hpStart, hpEnd: u.hp, start: u.start, fainted: u.fainted, withdrawn: u.withdrawn, moves: u.moves.map(m => m.id), ...(u.shiny ? { shiny: true } : {}),
      })),
      events,
      result: { winner, reason, ticks },
    },
  }
}

function buildUnits(setup: BattleSetup, grid: GridSpec & { maxUnits?: number }, content: ContentPack): Unit[] {
  const B = content.balance.battle
  const maxUnits = B.grids[setup.kind]!.maxUnits
  const out: Unit[] = []
  for (const side of ['attacker', 'defender'] as const) {
    const s = setup[side]
    if (s.units.length === 0) throw new BattleSetupError(`${side} has no units`)
    if (s.units.length > maxUnits) throw new BattleSetupError(`${side} has ${s.units.length} units (max ${maxUnits} for ${setup.kind})`)
    for (const u of s.units) {
      const species = content.species[u.species]
      if (!species) throw new BattleSetupError(`unknown species "${u.species}"`)
      if (!inDeployZone(u.cell, side, grid)) throw new BattleSetupError(`${side} unit ${u.pokemonId} is outside its deploy zone`)
      if (out.some(o => sameCell(o.start, u.cell))) throw new BattleSetupError(`two units on cell ${u.cell.x},${u.cell.y}`)
      const stats = computeStats(species, u.level, content.balance)
      if (u.hp <= 0) throw new BattleSetupError(`${u.pokemonId} has no HP`)
      const moves = movesForSpecies(species, content, !!u.champion).map(id => battleMove(content.moves[id]!, content))
      out.push({
        idx: out.length, side, pokemonId: u.pokemonId, species: u.species, types: species.types, level: u.level, stats, shiny: !!u.shiny,
        maxHp: stats.hp, hpStart: Math.min(u.hp, stats.hp), hp: Math.min(u.hp, stats.hp), start: u.cell, cell: u.cell, prev: null,
        role: u.role, moves, moveReady: moves.map(() => 0),
        tiles: tilesForSpeed(species.baseStats.speed, content),
        nextStep: 0, onField: true, fainted: false, withdrawn: false,
      })
    }
  }
  return out
}
