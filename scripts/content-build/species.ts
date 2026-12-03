/** content:build ① — PokeAPI species/pokemon/evolution-chain → content Species. */
import type { Species } from '../../src/content/schema.ts'
import { Species as SpeciesSchema } from '../../src/content/schema.ts'
import {
  ApiEvolutionChain, ApiPokemon, ApiSpecies,
  type ApiChainLink, type ApiEvolutionDetail,
} from './pokeapi-schema.ts'
import type { PokeApi } from './pokeapi.ts'

type Evolution = Species['evolution']
type EvolutionLink = Evolution['to'][number]
type Stage = Evolution['stage']

export function idFromUrl(url: string): number {
  const m = /\/(\d+)\/?$/.exec(url)
  if (!m) throw new Error(`Cannot parse id from url: ${url}`)
  return Number(m[1])
}

/** Fields that make an evolution more than a plain trigger (PokeAPI evolution_details). */
const CONDITION_KEYS = [
  'gender', 'held_item', 'known_move', 'known_move_type', 'location', 'min_affection', 'min_beauty',
  'min_happiness', 'needs_overworld_rain', 'party_species', 'party_type', 'relative_physical_stats',
  'time_of_day', 'trade_species', 'turn_upside_down',
] as const

function describeConditions(d: ApiEvolutionDetail): string | undefined {
  const parts: string[] = []
  for (const key of CONDITION_KEYS) {
    const v = (d as Record<string, unknown>)[key]
    if (v === null || v === undefined || v === false || v === '') continue
    const shown = typeof v === 'object' && v !== null && 'name' in v ? String((v as { name: unknown }).name) : String(v)
    parts.push(`${key}=${shown}`)
  }
  return parts.length ? parts.join(', ') : undefined
}

/**
 * Evolution stones of generations 1–4. Other `use-item` evolutions in PokeAPI
 * (linking-cord, galarica-*, protector via Legends: Arceus…) are later-game
 * alternatives to the original trade/level mechanics and are ignored.
 */
const EVOLUTION_STONES = new Set([
  'fire-stone', 'water-stone', 'thunder-stone', 'leaf-stone', 'moon-stone', 'sun-stone',
  'shiny-stone', 'dusk-stone', 'dawn-stone', 'ice-stone',
])

/**
 * Drops evolution details that belong to another form (playtest-2 B): PokeAPI lists e.g. Alolan
 * Sandshrew's ice stone next to Sandshrew's level 22, and the stone used to win. A detail is kept when
 * it needs no form or the species' own default form, and yields no form or the target's own. When no
 * detail is left (a species that only evolves through forms, e.g. Burmy), all of them are kept.
 */
export function baseFormDetails(from: string, to: string, details: ApiEvolutionDetail[]): ApiEvolutionDetail[] {
  const own = details.filter(d =>
    (!d.required_pokemon_form || d.required_pokemon_form.name === from) &&
    (!d.evolved_pokemon_form || d.evolved_pokemon_form.name === to))
  return own.length ? own : details
}

/** Priority: stone > trade > level > other (gen 1–4 mechanics first), among the base form's details. */
export function classifyLink(species: string, details: ApiEvolutionDetail[], from?: string): EvolutionLink {
  if (from) details = baseFormDetails(from, species, details)
  const stone = details.find(d => d.trigger.name === 'use-item' && d.item && EVOLUTION_STONES.has(d.item.name))
  if (stone) {
    // Keep a gender condition (Gallade: male, Froslass: female); the item itself is in `item`.
    const gender = (stone as Record<string, unknown>).gender
    return { species, trigger: 'stone', item: stone.item!.name, ...(typeof gender === 'number' ? { detail: `gender=${gender}` } : {}) }
  }
  const trade = details.find(d => d.trigger.name === 'trade')
  if (trade) return { species, trigger: 'trade', ...(trade.held_item ? { item: trade.held_item.name } : {}) }
  const level = details.find(d => d.trigger.name === 'level-up' && typeof d.min_level === 'number')
  if (level) {
    const detail = describeConditions(level)
    return { species, trigger: 'level', minLevel: level.min_level!, ...(detail ? { detail } : {}) }
  }
  const first = details.find(d => d.trigger.name !== 'use-item') ?? details[0]
  const detail = first ? [first.trigger.name, describeConditions(first)].filter(Boolean).join(': ') : 'unknown'
  const conditions = first?.trigger.name === 'level-up' ? structuredConditions(first) : undefined
  return { species, trigger: 'other', detail, ...(conditions ? { conditions } : {}) }
}

function structuredConditions(d: ApiEvolutionDetail): NonNullable<EvolutionLink['conditions']> | undefined {
  const r = d as Record<string, unknown>
  const name = (v: unknown) => (v && typeof v === 'object' && 'name' in v ? String((v as { name: unknown }).name) : undefined)
  const out: NonNullable<EvolutionLink['conditions']> = {}
  if (typeof r.min_happiness === 'number') out.friendship = true
  if (r.time_of_day === 'day' || r.time_of_day === 'night') out.timeOfDay = r.time_of_day
  const move = name(r.known_move)
  const item = name(r.held_item)
  const party = name(r.party_species)
  if (move) out.knownMove = move
  if (item) out.heldItem = item
  if (party) out.partySpecies = party
  return Object.keys(out).length ? out : undefined
}

/** Evolution info for every species in a chain with dex <= maxDex. */
export function analyzeChain(raw: unknown, maxDex: number): Record<string, Evolution> {
  const { chain } = ApiEvolutionChain.parse(raw)
  const out: Record<string, Evolution> = {}

  // Returns the deepest stage in this subtree (or 0 if the node is excluded).
  function visit(node: ApiChainLink, stage: number, from: string | null): number {
    if (idFromUrl(node.species.url) > maxDex) return 0
    const inRange = node.evolves_to.filter(k => idFromUrl(k.species.url) <= maxDex)
    // A link without evolution details is not a real evolution (e.g. phione → manaphy): separate root.
    for (const k of inRange.filter(k => k.evolution_details.length === 0)) visit(k, 1, null)
    const kids = inRange.filter(k => k.evolution_details.length > 0)
    let deepest = stage
    for (const k of kids) deepest = Math.max(deepest, visit(k, stage + 1, node.species.name))
    out[node.species.name] = {
      stage: stage as Stage,
      maxStage: deepest as Stage,
      from,
      to: kids.map(k => classifyLink(k.species.name, k.evolution_details, node.species.name)),
    }
    return deepest
  }
  visit(chain, 1, null)
  return out
}

const STAT_KEYS: Record<string, keyof Species['baseStats']> = {
  hp: 'hp', attack: 'attack', defense: 'defense',
  'special-attack': 'spAttack', 'special-defense': 'spDefense', speed: 'speed',
}

export function toSpecies(rawSpecies: unknown, rawPokemon: unknown, chain: Record<string, Evolution>): Species {
  const sp = ApiSpecies.parse(rawSpecies)
  const pk = ApiPokemon.parse(rawPokemon)
  const nameIn = (lang: string) => sp.names.find(n => n.language.name === lang)?.name
  const ko = nameIn('ko')
  const en = nameIn('en')
  if (!ko || !en) throw new Error(`${sp.name}: missing ko/en name`)
  const evolution = chain[sp.name]
  if (!evolution) throw new Error(`${sp.name}: not found in its evolution chain`)
  const baseStats = Object.fromEntries(pk.stats.map(s => [STAT_KEYS[s.stat.name], s.base_stat])) as Species['baseStats']
  if (!pk.sprites.front_default) throw new Error(`${sp.name}: missing front sprite`)

  return SpeciesSchema.parse({
    id: sp.name,
    dex: sp.id,
    name: { ko, en },
    types: [...pk.types].sort((a, b) => a.slot - b.slot).map(t => t.type.name),
    baseStats,
    captureRate: sp.capture_rate,
    genderRate: sp.gender_rate,
    growthRate: sp.growth_rate.name,
    isLegendary: sp.is_legendary,
    isMythical: sp.is_mythical,
    evolution,
    sprites: {
      front: pk.sprites.front_default, back: pk.sprites.back_default,
      frontShiny: pk.sprites.front_shiny, backShiny: pk.sprites.back_shiny,
    },
  })
}

export async function buildSpecies(api: PokeApi, maxDex: number, log: (msg: string) => void): Promise<Species[]> {
  const chains = new Map<number, Record<string, Evolution>>()
  const out: Species[] = []
  for (let dex = 1; dex <= maxDex; dex++) {
    const rawSpecies = await api.get(`/api/v2/pokemon-species/${dex}/`)
    const chainId = idFromUrl(ApiSpecies.parse(rawSpecies).evolution_chain.url)
    if (!chains.has(chainId)) chains.set(chainId, analyzeChain(await api.get(`/api/v2/evolution-chain/${chainId}/`), maxDex))
    const rawPokemon = await api.get(`/api/v2/pokemon/${dex}/`)
    out.push(toSpecies(rawSpecies, rawPokemon, chains.get(chainId)!))
    if (dex % 50 === 0) log(`species ${dex}/${maxDex}`)
  }
  return out
}
