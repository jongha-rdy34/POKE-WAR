/**
 * Grid tick battle engine (spec/SPEC-battle.md). Pure and deterministic:
 * simulateBattle(setup, rng, content) → { log, rng }. Knows nothing about GameState.
 */
import type { ContentPack } from '../../content/load.ts'
import { battleMovesFor, reachOf, type BattleMove } from '../../content/moves.ts'
import type { PokemonType } from '../../content/schema.ts'
import { chance, int, type RngState } from '../../core/rng.ts'
import { computeStats, type Stats } from '../roster/stats.ts'
import { computeDamage, damageRoll } from './damage.ts'
import { backEdge, chooseStep, distance, inDeployZone, sameCell, type GridSpec } from './grid.ts'
import { nearest, pickMove, pickTarget, type ChooserView, type TargetView } from './targeting.ts'
import { ray, shapeCells } from './shapes.ts'
import type { BattleEvent, BattleLog, BattleSetup, BattleSide, Cell, Role, Side, StatusKind } from './types.ts'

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
  /** P7 vanish: on the field but no one can target or hit it. */
  hidden: boolean
  /** Channelling or vanished: no action before this tick. */
  busyUntil: number
  /** P3/P5/P6 states (phase 12 L4): a few at most; one per kind and stat, a new one refreshes it. */
  statuses: { kind: StatusKind; stat?: 'dealt' | 'taken'; value: number; until: number; source: number }[]
}

export { reachOf }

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

/** Why the engine would refuse this setup (unknown species, cells, counts, HP), or null. */
export function setupProblem(setup: BattleSetup, content: ContentPack): string | null {
  const grid = content.balance.battle.grids[setup.kind]
  if (!grid) return `unknown battle kind "${setup.kind}"`
  try { buildUnits(setup, grid, content); return null } catch (e) {
    if (e instanceof BattleSetupError) return e.message
    throw e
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
  const enemiesOf = (u: Unit) => units.filter(e => e.onField && !e.hidden && e.side !== u.side)
  const view = (u: Unit): TargetView => ({ idx: u.idx, cell: u.cell, hp: u.hp, maxHp: u.maxHp, types: u.types })
  const chooser = (u: Unit): ChooserView => ({ cell: u.cell, role: u.role, types: u.types, moves: u.moves, stab: B.stab })
  const maxRange = (u: Unit) => Math.max(0, ...u.moves.map(reachOf))
  // P7/P8: hits scheduled for later ticks (channel pulses, delayed blasts, reappearing), run in order at the tick's start.
  const pending: { tick: number; seq: number; run: () => void }[] = []
  let seq = 0
  const schedule = (at: number, run: () => void) => { pending.push({ tick: at, seq: seq++, run }) }

  // phase 12 L4 states. Order within a tick (fixed, tested): 1. states that run out end;
  // 2. scheduled hits; 3. units act by speed. Within one move: damage → stun → taunt →
  // buffs/debuffs (on those hit, then the user, then allies) → heal.
  const statMod = (x: Unit, stat: 'dealt' | 'taken') => x.statuses.reduce((a, st) => (st.stat === stat ? a + st.value : a), 0)
  const stunned = (x: Unit, tick: number) => x.statuses.some(st => st.kind === 'stun' && st.until > tick)
  const tauntSource = (x: Unit): Unit | null => {
    const st = x.statuses.find(y => y.kind === 'taunt')
    const src = st ? units[st.source] : undefined
    return src && src.onField && !src.hidden ? src : null
  }
  const invulnerable = (x: Unit, tick: number) => x.statuses.some(st => st.kind === 'invulnerable' && st.until > tick)
  function addStatus(by: Unit, tick: number, x: Unit, kind: StatusKind, ticks: number, value = 0, stat?: 'dealt' | 'taken') {
    // Phase 15 T5: an invulnerable unit shrugs off what an enemy puts on it (stun, taunt, a lowering state).
    if (by.side !== x.side && invulnerable(x, tick) && (kind === 'stun' || kind === 'taunt' || kind === 'debuff')) return
    const until = tick + ticks
    x.statuses = x.statuses.filter(st => !(st.kind === kind && st.stat === stat))
    x.statuses.push({ kind, ...(stat ? { stat } : {}), value, until, source: by.idx })
    events.push({ tick, type: 'status', unit: by.idx, target: x.idx, kind, value, untilTick: until, ...(stat ? { stat } : {}) })
  }
  function expire(tick: number) {
    for (const x of units) {
      if (!x.statuses.length) continue
      const keep = x.statuses.filter(st => st.until > tick)
      if (x.onField) for (const st of x.statuses) if (st.until <= tick) events.push({ tick, type: 'status-end', unit: x.idx, target: x.idx, kind: st.kind })
      x.statuses = keep
    }
  }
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

  /** One hit of `move` by `u` on `t`: accuracy, damage, faint. */
  function strike(u: Unit, tick: number, move: BattleMove, t: Unit, areaMult: number) {
    if (!t.onField || t.hidden) return
    // Phase 15 T5: no damage while invulnerable (it can still be chosen as a target).
    if (invulnerable(t, tick)) {
      events.push({ tick, type: 'miss', unit: u.idx, target: t.idx })
      return
    }
    if (B.useAccuracy && move.accuracy !== null) {
      const roll = chance(rng, move.accuracy / 100)
      rng = roll.rng
      if (!roll.value) {
        events.push({ tick, type: 'miss', unit: u.idx, target: t.idx })
        return
      }
    }
    if (move.power <= 0) return
    const mine = sides[u.side]
    const theirs = sides[t.side]
    const modifier =
      B.roles[u.role]!.dealt * B.tactics[mine.tactic]!.dealt * mine.modifiers.damageDealt * (1 + (mine.modifiers.typePower?.[move.type] ?? 0)) *
      B.roles[t.role]!.taken * B.tactics[theirs.tactic]!.taken * theirs.modifiers.damageTaken * areaMult * B.damageScale *
      (1 + statMod(u, 'dealt')) * (1 + statMod(t, 'taken')) *
      B.rangeBand[rangeBand(move.range, content)]
    const roll = damageRoll(rng, B.rollMin)
    rng = roll.rng
    // P2: Water Spout's power follows the user's HP.
    const hpPower = move.effect?.hpPower
    const used = hpPower ? { ...move, power: Math.max(1, Math.round((hpPower * u.hp) / u.maxHp)) } : move
    const dmg = computeDamage({
      level: u.level, attackerTypes: u.types, attackerStats: u.stats,
      defenderTypes: t.types, defenderStats: t.stats, move: used, modifier, roll: roll.value, stab: B.stab,
    })
    t.hp = Math.max(0, t.hp - dmg.amount)
    events.push({ tick, type: 'damage', unit: u.idx, target: t.idx, amount: dmg.amount, hpAfter: t.hp, effectiveness: dmg.effectiveness })
    if (t.hp === 0) {
      t.onField = false
      t.fainted = true
      events.push({ tick, type: 'faint', unit: t.idx, by: u.idx })
    }
  }

  function attack(u: Unit, tick: number, move: BattleMove, target: Unit) {
    const mi = u.moves.indexOf(move)
    u.moveReady[mi] = tick + move.cooldownTicks
    events.push({ tick, type: 'use-move', unit: u.idx, move: move.id, target: target.idx, area: move.area })
    const hits = move.area
      ? [target, ...enemiesOf(u).filter(e => e !== target && distance(e.cell, target.cell) <= B.areaRadius)]
      : [target]
    const areaMult = hits.length > 1 ? B.areaMultiplier : 1
    for (const t of hits) strike(u, tick, move, t, areaMult)
  }

  type Plan = { target: Unit; cells: Cell[]; hits: Unit[]; heal?: Unit[] }
  const alliesOf = (u: Unit) => units.filter(a => a.onField && !a.hidden && a.side === u.side)
  const needsHeal = (a: Unit, percent: number) => a.hp / a.maxHp <= 1 - percent / 2

  /** Support moves (no damage, nothing on enemies): heal or buff when someone needs it (P4/P5). */
  function planSupport(u: Unit, move: BattleMove): Plan | null {
    const e = move.effect!
    const cells = e.shape.kind === 'self-square' || e.shape.kind === 'self-columns' ? shapeCells(e.shape, u.cell, u.side, null, grid) : [u.cell]
    const inCells = standingOn(cells, alliesOf(u))
    if (e.heal) {
      const h = e.heal
      const heal = h.to === 'self' ? (needsHeal(u, h.percent) ? [u] : [])
        : h.to === 'allies' ? inCells.filter(a => needsHeal(a, h.percent))
        // Phase 15 T4: everyone on the user's side, once any of them needs it.
        : h.to === 'all-allies' ? (alliesOf(u).some(a => needsHeal(a, h.percent)) ? alliesOf(u) : [])
        : alliesOf(u).filter(a => distance(u.cell, a.cell) <= move.range && needsHeal(a, h.percent)).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.idx - b.idx).slice(0, 1)
      return heal.length ? { target: u, cells, hits: [], heal } : null
    }
    if (!enemiesOf(u).some(x => distance(u.cell, x.cell) <= maxRange(u) + 1)) return null
    const lacking = e.statuses.some(st => (st.to === 'self' ? [u] : inCells).some(a => !a.statuses.some(x => x.kind === st.kind && x.stat === st.stat)))
    return lacking ? { target: u, cells, hits: [] } : null
  }

  /** After the damage of a legend move: stun, taunt, buffs and debuffs, heal (fixed order, P3–P6). */
  function afterHits(u: Unit, tick: number, move: BattleMove, hits: Unit[], cells: Cell[], heal?: Unit[]) {
    const e = move.effect!
    const alive = hits.filter(h => h.onField && !h.hidden)
    if (e.stun) for (const h of alive) addStatus(u, tick, h, 'stun', e.stun.ticks)
    if (e.taunt) for (const h of alive) addStatus(u, tick, h, 'taunt', e.taunt.ticks)
    const allies = standingOn(cells, alliesOf(u))
    for (const to of ['hits', 'self', 'allies'] as const) {
      for (const st of e.statuses.filter(x => x.to === to)) {
        const who = to === 'hits' ? alive : to === 'self' ? [u] : allies.length ? allies : [u]
        for (const x of who) addStatus(u, tick, x, st.kind, st.ticks, st.value, st.stat)
      }
    }
    if (e.heal) {
      const h = e.heal
      const who = heal ?? (h.to === 'self' ? [u] : h.to === 'allies' ? allies : [])
      for (const x of who) {
        if (!x.onField) continue
        const amount = Math.min(x.maxHp - x.hp, Math.round(x.maxHp * h.percent))
        x.hp += amount
        events.push({ tick, type: 'heal', unit: u.idx, target: x.idx, amount, hpAfter: x.hp })
      }
    }
  }
  const standingOn = (cells: Cell[], among: Unit[]) => among.filter(x => cells.some(c => sameCell(c, x.cell)))
  const byDistance = (u: Unit) => (a: Unit, b: Unit) => distance(u.cell, a.cell) - distance(u.cell, b.cell) || a.idx - b.idx
  const freeNextTo = (u: Unit, e: Unit): Cell | null => {
    const around = [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }].map(d => ({ x: e.cell.x + d.x, y: e.cell.y + d.y })).filter(isFree)
    around.sort((a, b) => distance(u.cell, a) - distance(u.cell, b) || a.y - b.y || a.x - b.x)
    return around[0] ?? null
  }

  /** Reach of the user's damaging moves (at least 1). */
  const damageReach = (u: Unit) => Math.max(1, ...u.moves.filter(m => m.power > 0).map(reachOf))
  /**
   * Could any damaging move of `u` hit someone from where it stands (cooldowns aside)? A unit whose
   * moves are shapes (a 4×3 beam in front) is not done walking just because an enemy is "in range".
   */
  function couldHit(u: Unit, foes: Unit[]): boolean {
    for (const m of u.moves) {
      if (m.power <= 0) continue
      const sh = m.effect?.shape
      if (sh && (sh.kind === 'self-square' || sh.kind === 'front-rect' || sh.kind === 'self-columns')) {
        if (standingOn(shapeCells(sh, u.cell, u.side, null, grid), foes).length) return true
      } else if (sh && (sh.kind === 'all-enemies' || sh.kind === 'random-cell')) {
        if (foes.length) return true
      } else if (foes.some(x => distance(u.cell, x.cell) <= m.range)) return true
    }
    return false
  }

  /** Who a legend move would hit now (P1), or null when it would hit no one. */
  function planEffect(u: Unit, move: BattleMove): Plan | null {
    const e = move.effect!
    const enemies = enemiesOf(u)
    if (!enemies.length) return null
    if (move.power <= 0 && !e.stun && !e.taunt && !e.statuses.some(st => st.to === 'hits')) return planSupport(u, move)
    // A move that does no damage (Leer, Lord of Time) waits until the fight reaches the user, so it
    // does not stand casting it from afar instead of closing in.
    if (move.power <= 0 && !enemies.some(x => distance(u.cell, x.cell) <= damageReach(u) + 1)) return null
    const sh = e.shape
    // Codex #9-2: a taunted unit's legend move goes for the taunter whatever its shape — an area
    // only when the taunter stands in it (as the main target), a random storm strikes the taunter.
    const taunted = tauntSource(u)
    if (sh.kind === 'self-square' || sh.kind === 'front-rect') {
      const cells = shapeCells(sh, u.cell, u.side, null, grid)
      const hits = standingOn(cells, enemies).sort(byDistance(u))
      if (taunted) return hits.includes(taunted) ? { target: taunted, cells, hits: [taunted, ...hits.filter(h => h !== taunted)] } : null
      return hits.length ? { target: hits[0]!, cells, hits } : null
    }
    if (sh.kind === 'all-enemies') {
      const all = [...enemies].sort(byDistance(u))
      const ordered = taunted ? [taunted, ...all.filter(h => h !== taunted)] : all
      const hits = sh.count ? ordered.slice(0, sh.count) : ordered
      return { target: hits[0]!, cells: hits.map(h => h.cell), hits }
    }
    if (sh.kind === 'random-cell') {
      if (taunted) return { target: taunted, cells: [taunted.cell], hits: [taunted] }
      const pool = [...enemies].sort((a, b) => a.idx - b.idx)
      const r = int(rng, 0, pool.length - 1)
      rng = r.rng
      const t = pool[r.value]!
      return { target: t, cells: [t.cell], hits: [t] }
    }
    // Phase 15 T5: a rush to the rearmost enemy (the one nearest its own back edge), unless taunted.
    if (e.rush?.to === 'rearmost' && !taunted) {
      const back = (x: Unit) => (x.side === 'defender' ? -x.cell.x : x.cell.x)
      const rear = enemies.filter(x => distance(u.cell, x.cell) <= move.range && (freeNextTo(u, x) !== null || distance(u.cell, x.cell) <= 1))
        .sort((a, b) => back(a) - back(b) || a.idx - b.idx)[0]
      if (rear) return { target: rear, cells: [rear.cell], hits: [rear] }
    }
    const reach = (taunted ? [taunted] : enemies).filter(x => distance(u.cell, x.cell) <= move.range && (!e.rush || freeNextTo(u, x) !== null || distance(u.cell, x.cell) <= 1))
    const picked = pickTarget(chooser(u), reach.map(view), sides[u.side].tactic === 'type-advantage')
    if (!picked) return null
    const t = units[picked.idx]!
    if (sh.kind === 'multi-target') {
      const hits = [t, ...reach.filter(x => x !== t).sort(byDistance(u))].slice(0, sh.count)
      return { target: t, cells: hits.map(h => h.cell), hits }
    }
    if (sh.kind === 'line') {
      const cells = ray(u.cell, t.cell, grid)
      const hits = cells.flatMap(c => enemies.filter(x => sameCell(x.cell, c))).slice(0, sh.pierce)
      return { target: t, cells, hits }
    }
    const cells = shapeCells(sh, u.cell, u.side, t.cell, grid)
    const hits = sh.kind === 'single' ? [t] : standingOn(cells, enemies).sort(byDistance(u))
    return { target: t, cells, hits }
  }

  /** Uses a legend move (P1/P2/P7/P8); its cooldown starts now. */
  function useEffect(u: Unit, tick: number, move: BattleMove, plan: Plan) {
    const e = move.effect!
    u.moveReady[u.moves.indexOf(move)] = tick + move.cooldownTicks
    const use = (cells: Cell[], target: Unit) => events.push({ tick, type: 'use-move', unit: u.idx, move: move.id, target: target.idx, area: false, shape: e.shape.kind, cells })
    if (e.vanishTicks) {
      // P7 Shadow Force: gone (untargetable) for a while, then out next to the target and strike.
      use([plan.target.cell], plan.target)
      const until = tick + e.vanishTicks
      u.hidden = true
      u.busyUntil = until
      events.push({ tick, type: 'status', unit: u.idx, target: u.idx, kind: 'vanish', value: 0, untilTick: until })
      schedule(until, () => {
        u.hidden = false
        events.push({ tick: until, type: 'status-end', unit: u.idx, target: u.idx, kind: 'vanish' })
        if (!u.onField) return
        const t = plan.target.onField ? plan.target : [...enemiesOf(u)].sort(byDistance(u))[0]
        if (!t) return
        const to = distance(u.cell, t.cell) <= 1 ? null : freeNextTo(u, t)
        if (to) {
          events.push({ tick: until, type: 'teleport', unit: u.idx, from: u.cell, to })
          u.cell = to
          u.prev = null
        }
        strike(u, until, move, t, 1)
        afterHits(u, until, move, [t], [t.cell])
      })
      return
    }
    if (e.rush) {
      // P7 rush: straight next to the target, hitting it (and with `pierce` everyone on the way).
      const t = plan.target
      const to = distance(u.cell, t.cell) <= 1 ? null : freeNextTo(u, t)
      const path = to ? ray(u.cell, to, grid).slice(0, distance(u.cell, to)) : []
      const hits = e.rush.pierce ? [...standingOn(path, enemiesOf(u)).filter(x => x !== t), t] : [t]
      use([...path, t.cell], t)
      if (to) {
        events.push({ tick, type: 'dash', unit: u.idx, from: u.cell, to, target: t.idx })
        u.cell = to
        u.prev = null
      }
      for (const h of hits) strike(u, tick, move, h, 1)
      afterHits(u, tick, move, hits, [...path, t.cell])
      if (e.invulnerableTicks) addStatus(u, tick, u, 'invulnerable', e.invulnerableTicks)
      return
    }
    use(plan.cells, plan.target)
    if (e.delayTicks) {
      // P8 Future Sight: whoever stands on the marked cells when it lands.
      const at = tick + e.delayTicks
      const cells = plan.cells
      events.push({ tick, type: 'delayed', unit: u.idx, cells, hitTick: at })
      schedule(at, () => {
        const hit = standingOn(cells, enemiesOf(u))
        for (const t of hit) strike(u, at, move, t, 1)
        afterHits(u, at, move, hit, cells)
      })
      return
    }
    if (e.channel) {
      // P8 held move: the first hit now, the rest `interval` ticks apart; a random-cell storm picks anew each time.
      const { hits, interval } = e.channel
      const last = tick + interval * (hits - 1)
      events.push({ tick, type: 'channel', unit: u.idx, cells: plan.cells, fromTick: tick, toTick: last })
      u.busyUntil = last
      for (const h of plan.hits) strike(u, tick, move, h, 1)
      afterHits(u, tick, move, plan.hits, plan.cells)
      for (let i = 1; i < hits; i++) {
        const at = tick + interval * i
        schedule(at, () => {
          if (!u.onField) return
          if (e.shape.kind === 'random-cell') {
            const p = planEffect(u, move)
            if (!p) return
            events.push({ tick: at, type: 'use-move', unit: u.idx, move: move.id, target: p.target.idx, area: false, shape: e.shape.kind, cells: p.cells })
            for (const h of p.hits) strike(u, at, move, h, 1)
            afterHits(u, at, move, p.hits, p.cells)
          } else {
            const hit = standingOn(plan.cells, enemiesOf(u))
            for (const h of hit) strike(u, at, move, h, 1)
            afterHits(u, at, move, hit, plan.cells)
          }
        })
      }
      return
    }
    for (const h of plan.hits) strike(u, tick, move, h, 1)
    afterHits(u, tick, move, plan.hits, plan.cells, plan.heal)
  }

  function act(u: Unit, tick: number) {
    const side = sides[u.side]
    if (u.hidden || u.busyUntil > tick || stunned(u, tick)) return
    // P6: a taunted unit only goes for the one who taunted it.
    const taunter = tauntSource(u)
    const enemies = taunter ? [taunter] : enemiesOf(u)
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
        // Codex #9-1: a legend move keeps its shape, range and effects while retreating (rush and
        // vanish would carry the unit forward, so those are left for ordinary moves).
        const plan = move?.effect && !move.effect.rush && !move.effect.vanishTicks ? planEffect(u, move) : null
        if (move && plan) {
          useEffect(u, tick, move, plan)
          return
        }
        const plain = move?.effect ? pickMove(chooser(u), u.moves.filter((m, i) => !m.effect && u.moveReady[i]! <= tick), view(t)) : move
        if (plain && (plain === move || distance(u.cell, t.cell) <= plain.range)) {
          attack(u, tick, plain, t)
          return
        }
      }
      if (u.nextStep <= tick) {
        const edge = backEdge(u.side, grid)
        travel(u, tick, () => chooseStep({ from: u.cell, side: u.side, goal: { x: edge, y: u.cell.y }, prev: u.prev, isFree }), () => u.cell.x === edge)
      }
      return
    }

    // 2. Legend moves first (phase 12): the strongest ready one that would hit someone.
    const readyEffects = u.moves.filter((m, i) => m.effect && u.moveReady[i]! <= tick).sort((a, b) => b.power - a.power)
    for (const m of readyEffects) {
      const plan = planEffect(u, m)
      if (plan) {
        useEffect(u, tick, m, plan)
        return
      }
    }
    // 2'. Attack with a ready ordinary move that reaches a target.
    const ready = u.moves.filter((m, i) => !m.effect && u.moveReady[i]! <= tick)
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
    if (distance(u.cell, closest.cell) <= range && couldHit(u, enemies)) {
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
      const foes = taunter ? [taunter] : enemiesOf(u)
      const c = nearest(u.cell, foes.map(view))
      return !c || (distance(u.cell, c.cell) <= range && couldHit(u, foes))
    }
    travel(u, tick, () => {
      const goal = nearest(u.cell, (taunter ? [taunter] : enemiesOf(u)).map(view))!.cell
      return chooseStep({ from: u.cell, side: u.side, goal, prev: u.prev, isFree, ...(limit ? { allowed: limit } : {}) })
    }, inRange)
  }

  let tick = 1
  let reason: 'wipeout' | 'time-limit' = 'time-limit'
  outer: for (; tick <= tickLimit; tick++) {
    expire(tick)
    // Scheduled hits of this tick first, in the order they were scheduled.
    if (pending.length) {
      const due = pending.filter(p => p.tick === tick).sort((a, b) => a.seq - b.seq)
      for (const p of due) {
        pending.splice(pending.indexOf(p), 1)
        p.run()
        if (!sideAlive('attacker') || !sideAlive('defender')) {
          reason = 'wipeout'
          break outer
        }
      }
    }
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
      const moves = battleMovesFor(species, content, !!u.champion)
      out.push({
        idx: out.length, side, pokemonId: u.pokemonId, species: u.species, types: species.types, level: u.level, stats, shiny: !!u.shiny,
        maxHp: stats.hp, hpStart: Math.min(u.hp, stats.hp), hp: Math.min(u.hp, stats.hp), start: u.cell, cell: u.cell, prev: null,
        role: u.role, moves, moveReady: moves.map(() => 0),
        tiles: tilesForSpeed(species.baseStats.speed, content),
        nextStep: 0, onField: true, fainted: false, withdrawn: false, hidden: false, busyUntil: 0, statuses: [],
      })
    }
  }
  return out
}
