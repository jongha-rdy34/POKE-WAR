/**
 * Recommended squad (docs/design/08-playtest-2.md A3): high average level with varied types.
 * Greedy over the pokemon free for this squad (not in another squad, not training): each pick is the
 * candidate with the best level − recommendTypePenalty × (picked members sharing one of its types).
 */
import type { ContentPack } from '../../content/load.ts'
import type { Faction } from '../../core/types.ts'

export function recommendSquad(f: Faction, squadId: string | null, content: ContentPack, size = content.balance.conquest.maxSquadSize): string[] {
  const penalty = content.balance.roster.recommendTypePenalty
  const taken = new Set([...f.training, ...f.squads.filter(q => q.id !== squadId).flatMap(q => q.pokemonIds)])
  const pool = f.pokemon.filter(p => !taken.has(p.id))
  const picked: typeof pool = []
  while (picked.length < size && pool.length) {
    const score = (p: (typeof pool)[number]) => {
      const types = content.species[p.species]!.types
      return p.level - penalty * picked.filter(q => content.species[q.species]!.types.some(t => types.includes(t))).length
    }
    pool.sort((a, b) => score(b) - score(a) || b.level - a.level || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    picked.push(pool.shift()!)
  }
  return picked.map(p => p.id)
}
