/** Effect families and type colours (self-made, no official assets). Pure: shared by scene, gallery and tests. */
import type { BattleMove } from '../../content/moves.ts'
import type { PokemonType } from '../../content/schema.ts'

export type EffectKind = 'strike' | 'projectile' | 'burst'

/** Melee (range 1) → strike; area → burst (ring/wave at the target); otherwise → projectile (orb/beam). */
export function effectKind(move: Pick<BattleMove, 'range' | 'area'>): EffectKind {
  if (move.area) return 'burst'
  return move.range <= 1 ? 'strike' : 'projectile'
}

export const TYPE_COLORS: Record<PokemonType, number> = {
  normal: 0xa8a77a, fire: 0xee8130, water: 0x6390f0, electric: 0xf7d02c, grass: 0x7ac74c, ice: 0x96d9d6,
  fighting: 0xc22e28, poison: 0xa33ea1, ground: 0xe2bf65, flying: 0xa98ff3, psychic: 0xf95587, bug: 0xa6b91a,
  rock: 0xb6a136, ghost: 0x735797, dragon: 0x6f35fc, dark: 0x705746, steel: 0xb7b7ce, fairy: 0xd685ad,
}

/** Shape variant per type so effects differ by more than colour. */
export type Shape = 'orb' | 'bolt' | 'leaf' | 'shard' | 'wave' | 'star'
export const TYPE_SHAPES: Record<PokemonType, Shape> = {
  normal: 'orb', fire: 'orb', water: 'wave', electric: 'bolt', grass: 'leaf', ice: 'shard',
  fighting: 'star', poison: 'orb', ground: 'shard', flying: 'wave', psychic: 'star', bug: 'leaf',
  rock: 'shard', ghost: 'wave', dragon: 'bolt', dark: 'orb', steel: 'shard', fairy: 'star',
}
