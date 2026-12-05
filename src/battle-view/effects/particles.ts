/**
 * Pure particle layout for the three effect families. Deterministic (hash-based jitter, no RNG
 * state) so a replay always looks the same. A global cap keeps big 10:10 fights cheap on
 * integrated GPUs (plan risk table).
 */
import type { Cell } from '../../systems/battle/types.ts'
import type { EffectKind, Shape } from './kinds.ts'

export const MAX_PARTICLES = 240
const WANT: Record<EffectKind, number> = { strike: 8, projectile: 10, burst: 18 }

export interface Particle {
  x: number
  y: number
  size: number
  alpha: number
  rotation: number
  shape: Shape
}

export interface ParticleInput {
  kind: EffectKind
  shape: Shape
  from: Cell
  to: Cell
  /** 0..1 */
  progress: number
  cell: number
  seed: number
}

export function perEffectBudget(activeEffects: number): number {
  return activeEffects <= 0 ? 0 : Math.floor(MAX_PARTICLES / activeEffects)
}

/** Cheap deterministic hash → [0, 1). */
function jitter(seed: number, i: number): number {
  let h = (seed * 374761393 + i * 668265263) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** `more`: legends want 1.5× and super legends 2× the particles (phase 12 L5), within `budget`. */
export function particlesFor(p: ParticleInput, budget: number, more = 1): Particle[] {
  const n = Math.min(Math.round(WANT[p.kind] * more), budget)
  const c = p.cell
  const fx = (p.from.x + 0.5) * c
  const fy = (p.from.y + 0.5) * c
  const tx = (p.to.x + 0.5) * c
  const ty = (p.to.y + 0.5) * c
  const out: Particle[] = []
  for (let i = 0; i < n; i++) {
    const j = jitter(p.seed, i)
    const k = jitter(p.seed + 17, i)
    const angle = (i / n) * Math.PI * 2 + j
    switch (p.kind) {
      case 'strike': {
        // Slash/impact: sparks fly outward from the target.
        const r = c * (0.1 + 0.45 * p.progress) * (0.6 + 0.4 * k)
        out.push({ x: tx + Math.cos(angle) * r, y: ty + Math.sin(angle) * r, size: c * 0.09 * (1 - p.progress * 0.6), alpha: 1 - p.progress, rotation: angle, shape: p.shape })
        break
      }
      case 'projectile': {
        // Orb/beam: a head travelling to the target with a trailing tail.
        const t = Math.max(0, p.progress - i * 0.04)
        const wobble = (j - 0.5) * c * 0.15
        out.push({ x: fx + (tx - fx) * t + wobble, y: fy + (ty - fy) * t + wobble, size: c * (i === 0 ? 0.16 : 0.08 * (1 - i / n)), alpha: i === 0 ? 1 : 0.7 * (1 - i / n), rotation: angle, shape: p.shape })
        break
      }
      case 'burst': {
        // Ring/wave expanding around the target.
        const r = c * (0.3 + 1.3 * p.progress) * (0.9 + 0.2 * k)
        out.push({ x: tx + Math.cos(angle) * r, y: ty + Math.sin(angle) * r, size: c * 0.08, alpha: 1 - p.progress, rotation: angle, shape: p.shape })
        break
      }
    }
  }
  return out
}
