/** 18-type effectiveness chart (generation 6+, fairy included — PokeAPI current types, SPEC 해결된 질문). */
import { TYPES, type PokemonType } from '../../content/schema.ts'

const STRONG: Partial<Record<PokemonType, PokemonType[]>> = {
  fire: ['grass', 'ice', 'bug', 'steel'],
  water: ['fire', 'ground', 'rock'],
  electric: ['water', 'flying'],
  grass: ['water', 'ground', 'rock'],
  ice: ['grass', 'ground', 'flying', 'dragon'],
  fighting: ['normal', 'ice', 'rock', 'dark', 'steel'],
  poison: ['grass', 'fairy'],
  ground: ['fire', 'electric', 'poison', 'rock', 'steel'],
  flying: ['grass', 'fighting', 'bug'],
  psychic: ['fighting', 'poison'],
  bug: ['grass', 'psychic', 'dark'],
  rock: ['fire', 'ice', 'flying', 'bug'],
  ghost: ['psychic', 'ghost'],
  dragon: ['dragon'],
  dark: ['psychic', 'ghost'],
  steel: ['ice', 'rock', 'fairy'],
  fairy: ['fighting', 'dragon', 'dark'],
}
const WEAK: Partial<Record<PokemonType, PokemonType[]>> = {
  normal: ['rock', 'steel'],
  fire: ['fire', 'water', 'rock', 'dragon'],
  water: ['water', 'grass', 'dragon'],
  electric: ['electric', 'grass', 'dragon'],
  grass: ['fire', 'grass', 'poison', 'flying', 'bug', 'dragon', 'steel'],
  ice: ['fire', 'water', 'ice', 'steel'],
  fighting: ['poison', 'flying', 'psychic', 'bug', 'fairy'],
  poison: ['poison', 'ground', 'rock', 'ghost'],
  ground: ['grass', 'bug'],
  flying: ['electric', 'rock', 'steel'],
  psychic: ['psychic', 'steel'],
  bug: ['fire', 'fighting', 'poison', 'flying', 'ghost', 'steel', 'fairy'],
  rock: ['fighting', 'ground', 'steel'],
  ghost: ['dark'],
  dragon: ['steel'],
  dark: ['fighting', 'dark', 'fairy'],
  steel: ['fire', 'water', 'electric', 'steel'],
  fairy: ['fire', 'poison', 'steel'],
}
const IMMUNE: Partial<Record<PokemonType, PokemonType[]>> = {
  normal: ['ghost'],
  electric: ['ground'],
  fighting: ['ghost'],
  poison: ['steel'],
  ground: ['flying'],
  psychic: ['dark'],
  ghost: ['normal'],
  dragon: ['fairy'],
}

export const TYPE_CHART = Object.fromEntries(
  TYPES.map(atk => [atk, Object.fromEntries(TYPES.map(def => {
    if (IMMUNE[atk]?.includes(def)) return [def, 0]
    if (STRONG[atk]?.includes(def)) return [def, 2]
    if (WEAK[atk]?.includes(def)) return [def, 0.5]
    return [def, 1]
  }))]),
) as Record<PokemonType, Record<PokemonType, number>>

/** Original multiplier: the product of the chart over the defender's types (0, 0.25 … 4). */
export function rawEffectiveness(attack: PokemonType, defender: readonly PokemonType[]): number {
  return defender.reduce((m, t) => m * TYPE_CHART[attack][t], 1)
}

/**
 * SPEC-delta-playtest1 R5: the original product mapped to a compressed scale — 4 → 2, 2 → 1.5,
 * 1 → 1, 0.5 → 0.75, 0.25 → 0.5, 0 (immune) → 0.25 (immunities still take some damage).
 */
export const COMPRESSED_EFFECTIVENESS: Readonly<Record<string, number>> = { 4: 2, 2: 1.5, 1: 1, 0.5: 0.75, 0.25: 0.5, 0: 0.25 }

export function effectiveness(attack: PokemonType, defender: readonly PokemonType[]): number {
  return COMPRESSED_EFFECTIVENESS[String(rawEffectiveness(attack, defender))]!
}
