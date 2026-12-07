/**
 * content:build ③ — node encounter tables from PokeAPI location-areas.
 * Mapping (node → areas, versions per region, manual supplements) lives in
 * content/encounter-map.json and is edited by hand.
 */
import { z } from 'zod'
import { EncounterEntry, Slug, type EncounterEntry as Entry } from '../../src/content/schema.ts'
import { idFromUrl } from './species.ts'
import type { PokeApi } from './pokeapi.ts'

export const EncounterMap = z.object({
  /** region id → game versions to read (first-party games of that region). */
  versions: z.record(Slug, z.array(Slug).min(1)),
  /** Species left out of every table (phase 14: baby pokemon stay out of the wild, R10). */
  excludeSpecies: z.array(Slug).default([]),
  nodes: z.record(Slug, z.object({
    region: Slug,
    areas: z.array(Slug),
    manual: z.array(EncounterEntry).optional(),
  })),
})
export type EncounterMap = z.infer<typeof EncounterMap>

const NamedRef = z.object({ name: z.string(), url: z.string() })
const ApiLocationArea = z.object({
  name: z.string(),
  pokemon_encounters: z.array(z.object({
    pokemon: NamedRef,
    version_details: z.array(z.object({
      version: NamedRef,
      encounter_details: z.array(z.object({
        chance: z.number(),
        min_level: z.number().int(),
        max_level: z.number().int(),
        method: NamedRef,
        condition_values: z.array(NamedRef),
      })),
    })),
  })),
})

/** Regular wild encounters. Gifts, statics and event-only methods are excluded. */
const METHODS = new Set(['walk', 'surf', 'old-rod', 'good-rod', 'super-rod', 'rock-smash', 'headbutt', 'feebas-tile-fishing'])
/** Conditional slots that are not normal wild encounters (radio sounds, swarms, GBA dual-slot, bug contest). */
const EXCLUDED_CONDITION = /^(radio-(hoenn|sinnoh)|swarm-yes|slot2-(?!none)|bug-catching-contest-yes)/

export interface AreaWeight {
  minLevel: number
  maxLevel: number
  weight: number
}

/** species → weight share (each listed version normalized to 100, then averaged). */
export function areaWeights(raw: unknown, versions: string[], maxDex: number): Record<string, AreaWeight> {
  const area = ApiLocationArea.parse(raw)
  const perVersion = new Map<string, Map<string, AreaWeight>>()

  for (const pe of area.pokemon_encounters) {
    if (idFromUrl(pe.pokemon.url) > maxDex) continue
    for (const vd of pe.version_details) {
      if (!versions.includes(vd.version.name)) continue
      for (const d of vd.encounter_details) {
        if (!METHODS.has(d.method.name)) continue
        if (d.condition_values.some(c => EXCLUDED_CONDITION.test(c.name))) continue
        const table = perVersion.get(vd.version.name) ?? new Map<string, AreaWeight>()
        perVersion.set(vd.version.name, table)
        const prev = table.get(pe.pokemon.name)
        table.set(pe.pokemon.name, {
          minLevel: Math.min(prev?.minLevel ?? Infinity, d.min_level),
          maxLevel: Math.max(prev?.maxLevel ?? -Infinity, d.max_level),
          weight: (prev?.weight ?? 0) + d.chance,
        })
      }
    }
  }

  const out: Record<string, AreaWeight> = {}
  const n = perVersion.size
  for (const table of perVersion.values()) {
    const total = [...table.values()].reduce((s, e) => s + e.weight, 0)
    for (const [species, e] of table) {
      const prev = out[species]
      out[species] = {
        minLevel: Math.min(prev?.minLevel ?? Infinity, e.minLevel),
        maxLevel: Math.max(prev?.maxLevel ?? -Infinity, e.maxLevel),
        weight: (prev?.weight ?? 0) + (e.weight / total) * (100 / n),
      }
    }
  }
  return out
}

const round1 = (x: number) => Math.round(x * 10) / 10

export function mergeNodeTable(areas: Record<string, AreaWeight>[], manual: Entry[]): Entry[] {
  const merged = new Map<string, AreaWeight>()
  const add = (species: string, e: AreaWeight) => {
    const prev = merged.get(species)
    merged.set(species, {
      minLevel: Math.min(prev?.minLevel ?? Infinity, e.minLevel),
      maxLevel: Math.max(prev?.maxLevel ?? -Infinity, e.maxLevel),
      weight: (prev?.weight ?? 0) + e.weight,
    })
  }
  for (const a of areas) for (const [species, e] of Object.entries(a)) add(species, e)
  for (const m of manual) add(m.species, m)
  const total = [...merged.values()].reduce((s, e) => s + e.weight, 0)
  return [...merged.entries()]
    .map(([species, e]) => ({ species, minLevel: e.minLevel, maxLevel: e.maxLevel, weight: Math.max(0.1, round1((e.weight / total) * 100)) }))
    .sort((a, b) => b.weight - a.weight || a.species.localeCompare(b.species))
}

export interface NodeReport {
  node: string
  areas: number
  species: number
  manual: number
}

export async function buildEncounters(api: PokeApi, map: EncounterMap, maxDex: number): Promise<{ encounters: Record<string, Entry[]>; report: NodeReport[] }> {
  const index = z.object({ results: z.array(NamedRef) }).parse(await api.get('/api/v2/location-area/'))
  const urlByName = new Map(index.results.map(r => [r.name, r.url]))
  const encounters: Record<string, Entry[]> = {}
  const report: NodeReport[] = []
  for (const [nodeId, spec] of Object.entries(map.nodes)) {
    const versions = map.versions[spec.region]
    if (!versions) throw new Error(`encounter-map: no versions for region "${spec.region}"`)
    const areas: Record<string, AreaWeight>[] = []
    for (const name of spec.areas) {
      const url = urlByName.get(name)
      if (!url) throw new Error(`encounter-map: unknown location-area "${name}" (node ${nodeId})`)
      areas.push(areaWeights(await api.get(url), versions, maxDex))
    }
    const out = new Set(map.excludeSpecies)
    encounters[nodeId] = mergeNodeTable(areas.map(a => Object.fromEntries(Object.entries(a).filter(([sp]) => !out.has(sp)))), spec.manual ?? [])
    report.push({ node: nodeId, areas: spec.areas.length, species: encounters[nodeId].length, manual: spec.manual?.length ?? 0 })
  }
  return { encounters, report }
}
