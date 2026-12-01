/**
 * Original experience curves (total exp needed to reach level n), keyed by PokeAPI growth-rate slug.
 * Reference: Bulbapedia "Experience" — erratic = slow-then-very-fast, fluctuating = fast-then-very-slow.
 */
import type { Species } from '../../content/schema.ts'

type Growth = Species['growthRate']
export const MAX_LEVEL = 100

const CURVES: Record<Growth, (n: number) => number> = {
  fast: n => (4 * n ** 3) / 5,
  medium: n => n ** 3,
  'medium-slow': n => (6 / 5) * n ** 3 - 15 * n ** 2 + 100 * n - 140,
  slow: n => (5 * n ** 3) / 4,
  'slow-then-very-fast': n => {
    if (n < 50) return (n ** 3 * (100 - n)) / 50
    if (n < 68) return (n ** 3 * (150 - n)) / 100
    if (n < 98) return (n ** 3 * Math.floor((1911 - 10 * n) / 3)) / 500
    return (n ** 3 * (160 - n)) / 100
  },
  'fast-then-very-slow': n => {
    if (n < 15) return (n ** 3 * (Math.floor((n + 1) / 3) + 24)) / 50
    if (n < 36) return (n ** 3 * (n + 14)) / 50
    return (n ** 3 * (Math.floor(n / 2) + 32)) / 50
  },
}

export function expForLevel(growth: Growth, level: number): number {
  if (level <= 1) return 0
  return Math.max(0, Math.floor(CURVES[growth](Math.min(level, MAX_LEVEL))))
}

/** Highest level whose threshold is ≤ exp. */
export function levelForExp(growth: Growth, exp: number): number {
  let level = 1
  while (level < MAX_LEVEL && expForLevel(growth, level + 1) <= exp) level++
  return level
}
