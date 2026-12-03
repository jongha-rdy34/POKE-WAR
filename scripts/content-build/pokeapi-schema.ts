/** Minimal shapes of the PokeAPI responses we read. Third-party data is validated before use. */
import { z } from 'zod'

const NamedRef = z.object({ name: z.string(), url: z.string() })
const LangName = z.object({ name: z.string(), language: z.object({ name: z.string() }) })

export const ApiSpecies = z.object({
  id: z.number().int(),
  name: z.string(),
  capture_rate: z.number().int(),
  /** Eighths female; -1 = genderless. */
  gender_rate: z.number().int().min(-1).max(8),
  growth_rate: NamedRef,
  is_legendary: z.boolean(),
  is_mythical: z.boolean(),
  evolves_from_species: NamedRef.nullable(),
  evolution_chain: z.object({ url: z.string() }),
  names: z.array(LangName),
})
export type ApiSpecies = z.infer<typeof ApiSpecies>

export const ApiPokemon = z.object({
  id: z.number().int(),
  types: z.array(z.object({ slot: z.number(), type: NamedRef })),
  stats: z.array(z.object({ base_stat: z.number().int(), stat: NamedRef })),
  sprites: z.object({
    front_default: z.string().nullable(), back_default: z.string().nullable(),
    front_shiny: z.string().nullable(), back_shiny: z.string().nullable(),
  }),
})
export type ApiPokemon = z.infer<typeof ApiPokemon>

export const ApiEvolutionDetail = z.looseObject({
  trigger: NamedRef,
  min_level: z.number().nullable().optional(),
  item: NamedRef.nullable().optional(),
  held_item: NamedRef.nullable().optional(),
  /** Set when only one form evolves this way (e.g. sandshrew-alola + ice stone). */
  required_pokemon_form: NamedRef.nullable().optional(),
  /** Set when the evolution yields a specific form (e.g. raichu-alola). */
  evolved_pokemon_form: NamedRef.nullable().optional(),
})
export type ApiEvolutionDetail = z.infer<typeof ApiEvolutionDetail>

export interface ApiChainLink {
  species: { name: string; url: string }
  evolution_details: ApiEvolutionDetail[]
  evolves_to: ApiChainLink[]
}
export const ApiChainLink: z.ZodType<ApiChainLink> = z.lazy(() =>
  z.object({
    species: NamedRef,
    evolution_details: z.array(ApiEvolutionDetail),
    evolves_to: z.array(ApiChainLink),
  }),
)
export const ApiEvolutionChain = z.object({ id: z.number().int(), chain: ApiChainLink })
export type ApiEvolutionChain = z.infer<typeof ApiEvolutionChain>
