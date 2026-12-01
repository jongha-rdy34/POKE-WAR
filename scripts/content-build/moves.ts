/** content:build ② — move facts for every move referenced by the representative-move tables. */
import { z } from 'zod'
import { Move as MoveSchema, type Move, type MoveOverrides, type MovesByType } from '../../src/content/schema.ts'
import type { PokeApi } from './pokeapi.ts'

const NamedRef = z.object({ name: z.string(), url: z.string() })

const ApiMove = z.object({
  id: z.number().int(),
  name: z.string(),
  type: NamedRef,
  damage_class: NamedRef,
  power: z.number().int().nullable(),
  accuracy: z.number().int().nullable(),
  target: NamedRef,
  names: z.array(z.object({ name: z.string(), language: z.object({ name: z.string() }) })),
})

const ApiList = z.object({ results: z.array(NamedRef) })

export function toMove(raw: unknown): Move {
  const m = ApiMove.parse(raw)
  const nameIn = (lang: string) => m.names.find(n => n.language.name === lang)?.name
  return MoveSchema.parse({
    id: m.name,
    name: { ko: nameIn('ko'), en: nameIn('en') },
    type: m.type.name,
    damageClass: m.damage_class.name,
    power: m.power,
    accuracy: m.accuracy,
    target: m.target.name,
  })
}

export function neededMoveIds(table: MovesByType, overrides: MoveOverrides): string[] {
  const ids = new Set<string>()
  for (const row of Object.values(table)) for (const id of [...(row?.physical ?? []), ...(row?.special ?? [])]) if (id) ids.add(id)
  for (const list of [...Object.values(overrides.species), ...Object.values(overrides.championSpecies ?? {})]) list.forEach(id => ids.add(id))
  for (const id of Object.keys(overrides.moves)) ids.add(id)
  return [...ids].sort()
}

export async function buildMoves(api: PokeApi, ids: string[]): Promise<Move[]> {
  const index = ApiList.parse(await api.get('/api/v2/move/'))
  const urlByName = new Map(index.results.map(r => [r.name, r.url]))
  const out: Move[] = []
  for (const id of ids) {
    const url = urlByName.get(id)
    if (!url) throw new Error(`Unknown move "${id}" (not in PokeAPI move list)`)
    out.push(toMove(await api.get(url)))
  }
  return out
}
