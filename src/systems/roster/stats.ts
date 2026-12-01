/**
 * Stats from the original formula with fixed IV/EV and a neutral nature (SPEC: 개체값·노력치 고정):
 *   HP    = floor((2B + IV + floor(EV/4)) × L / 100) + L + 10
 *   other = floor((2B + IV + floor(EV/4)) × L / 100) + 5
 */
import type { Balance, Species } from '../../content/schema.ts'

export type Stats = Species['baseStats']

export function computeStats(species: Species, level: number, balance: Balance): Stats {
  const { iv, ev } = balance.roster
  const core = (base: number) => Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100)
  const b = species.baseStats
  return {
    hp: core(b.hp) + level + 10,
    attack: core(b.attack) + 5,
    defense: core(b.defense) + 5,
    spAttack: core(b.spAttack) + 5,
    spDefense: core(b.spDefense) + 5,
    speed: core(b.speed) + 5,
  }
}

export function maxHp(species: Species, level: number, balance: Balance): number {
  return computeStats(species, level, balance).hp
}
