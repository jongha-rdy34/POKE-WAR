/**
 * Pure playback model: what the battle looks like at a (fractional) tick.
 * BattleScene renders it; no Pixi here so it can be unit tested in Node.
 */
import type { BattleEvent, BattleLog, Cell, StatusKind } from '../systems/battle/types.ts'

/** Ticks a one-tile move animation takes. */
export const TWEEN_TICKS = 6
/** Ticks a dash (Volt Tackle) takes on screen: much faster than walking. */
export const DASH_TICKS = 2
/** Ticks an attack effect stays on screen. */
export const EFFECT_TICKS = 8
/** Ticks a type-matchup caption floats above the target. */
export const CAPTION_TICKS = 12
/** Ticks a fainted/withdrawn unit fades before disappearing. */
export const FADE_TICKS = 10

export interface UnitFrame {
  unit: number
  x: number
  y: number
  hp: number
  maxHp: number
  visible: boolean
  fainting: boolean
  /** Mid-dash: the scene draws a speed trail from `trailFrom`. */
  dashing: boolean
  trailFrom: Cell | null
  /** phase 12 L5: states shown as icons; vanished units are drawn faint. */
  statuses: StatusKind[]
}

/** phase 12 L5 floor marker: a move's cells (area), a coming blast (warn), or a held beam (channel). */
export interface MarkFrame {
  move: string
  unit: number
  kind: 'area' | 'warn' | 'channel'
  cells: Cell[]
  /** 0..1 */
  progress: number
}

export interface EffectFrame {
  unit: number
  target: number
  move: string
  area: boolean
  from: Cell
  to: Cell
  /** 0..1 */
  progress: number
}

/** Type-matchup caption over a unit (C5 상성 문구). */
export interface CaptionFrame {
  unit: number
  kind: 'super' | 'weak' | 'immune' | 'miss'
  /** 0..1 */
  progress: number
}

export const CAPTION_TEXT: Record<CaptionFrame['kind'], string> = {
  super: '효과가 굉장했다!',
  weak: '효과가 별로인 듯하다…',
  immune: '효과가 없다',
  miss: '빗나갔다',
}

export interface Frame {
  tick: number
  units: UnitFrame[]
  effects: EffectFrame[]
  captions: CaptionFrame[]
  marks: MarkFrame[]
}

export interface Playback {
  duration: number
  at(tick: number): Frame
}

export function createPlayback(log: BattleLog): Playback {
  const events: BattleEvent[] = log.events
  const lastTick = events.at(-1)?.tick ?? 0
  const duration = Math.max(log.result.ticks, lastTick) + FADE_TICKS

  return {
    duration,
    at(tick: number): Frame {
      const pos: Cell[] = log.units.map(u => u.start)
      // Tiles moved in the same tick form one path animated over TWEEN_TICKS.
      const tween: ({ path: Cell[]; start: number; ticks: number; dash: boolean } | null)[] = log.units.map(() => null)
      const hp = log.units.map(u => u.hpStart)
      const gone: (number | null)[] = log.units.map(() => null)
      const effects: EffectFrame[] = []
      const captions: CaptionFrame[] = []
      const marks: MarkFrame[] = []
      const states: Map<StatusKind, number>[] = log.units.map(() => new Map())
      let lastMove = ''
      const caption = (unit: number, kind: CaptionFrame['kind'], at: number) => {
        if (tick - at < CAPTION_TICKS) captions.push({ unit, kind, progress: (tick - at) / CAPTION_TICKS })
      }
      for (const e of events) {
        if (e.tick > tick) break
        switch (e.type) {
          case 'move': {
            const t = tween[e.unit]
            if (t && t.start === e.tick && !t.dash) t.path.push(e.to)
            else tween[e.unit] = { path: [e.from, e.to], start: e.tick, ticks: TWEEN_TICKS, dash: false }
            pos[e.unit] = e.to
            break
          }
          case 'dash':
            tween[e.unit] = { path: [e.from, e.to], start: e.tick, ticks: DASH_TICKS, dash: true }
            pos[e.unit] = e.to
            break
          case 'heal':
            hp[e.target] = e.hpAfter
            break
          case 'teleport':
            // phase 12 P7: reappears at once (no walk between).
            tween[e.unit] = null
            pos[e.unit] = e.to
            break
          case 'damage':
            hp[e.target] = e.hpAfter
            if (e.effectiveness === 0) caption(e.target, 'immune', e.tick)
            else if (e.effectiveness > 1) caption(e.target, 'super', e.tick)
            else if (e.effectiveness < 1) caption(e.target, 'weak', e.tick)
            break
          case 'faint':
          case 'withdraw':
            gone[e.unit] = e.tick
            break
          case 'status':
            states[e.target]!.set(e.kind, e.untilTick)
            break
          case 'status-end':
            states[e.target]!.delete(e.kind)
            break
          case 'delayed':
            if (tick < e.hitTick) marks.push({ move: lastMove, unit: e.unit, kind: 'warn', cells: e.cells, progress: (tick - e.tick) / Math.max(1, e.hitTick - e.tick) })
            break
          case 'channel':
            if (tick <= e.toTick) marks.push({ move: lastMove, unit: e.unit, kind: 'channel', cells: e.cells, progress: (tick - e.fromTick) / Math.max(1, e.toTick - e.fromTick) })
            break
          case 'use-move':
            lastMove = e.move
            if (e.cells && tick - e.tick < EFFECT_TICKS * 2) marks.push({ move: e.move, unit: e.unit, kind: 'area', cells: e.cells, progress: (tick - e.tick) / (EFFECT_TICKS * 2) })
            if (tick - e.tick < EFFECT_TICKS) {
              effects.push({ unit: e.unit, target: e.target, move: e.move, area: e.area, from: pos[e.unit]!, to: pos[e.target]!, progress: (tick - e.tick) / EFFECT_TICKS })
            }
            break
          case 'miss':
            caption(e.target, 'miss', e.tick)
            break
        }
      }
      const units = log.units.map((u, i): UnitFrame => {
        const t = tween[i]
        let x = pos[i]!.x
        let y = pos[i]!.y
        const moving = !!t && tick - t.start < t.ticks
        if (t && moving) {
          const along = Math.max(0, (tick - t.start) / t.ticks) * (t.path.length - 1)
          const seg = Math.min(t.path.length - 2, Math.floor(along))
          const k = along - seg
          const a = t.path[seg]!
          const b = t.path[seg + 1]!
          x = a.x + (b.x - a.x) * k
          y = a.y + (b.y - a.y) * k
        }
        const goneAt = gone[i] ?? null
        return {
          unit: i, x, y, hp: hp[i]!, maxHp: u.maxHp,
          fainting: goneAt !== null && tick - goneAt < FADE_TICKS,
          visible: goneAt === null || tick - goneAt < FADE_TICKS,
          dashing: moving && !!t?.dash,
          trailFrom: moving && t?.dash ? t.path[0]! : null,
          statuses: [...states[i]!.entries()].filter(([, until]) => until > tick).map(([k]) => k),
        }
      })
      return { tick, units, effects, captions, marks }
    },
  }
}
