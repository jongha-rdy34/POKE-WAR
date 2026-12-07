/**
 * Phase 14 N8: a game uses the regions it was started with. Saves from before Sinnoh have three
 * factions; they load and play with the content restricted to those regions (Sinnoh nodes, routes,
 * league, trainers, rebels, bosses, quests and regional legends left out), exactly as before.
 * New games use every region. Memoized: the same pack object comes back for the same regions.
 */
import type { ContentPack } from './load.ts'

const cache = new WeakMap<ContentPack, Map<string, ContentPack>>()

/** The regions a game is played with: one faction per region. */
export const regionsOf = (state: { factions: readonly { id: string }[] }): string[] => state.factions.map(f => f.id)

export function restrictContent(content: ContentPack, regionIds: readonly string[]): ContentPack {
  const keep = new Set(regionIds)
  if (content.regions.every(r => keep.has(r.id))) return content
  const key = [...keep].sort().join(',')
  const byKey = cache.get(content) ?? new Map<string, ContentPack>()
  cache.set(content, byKey)
  const hit = byKey.get(key)
  if (hit) return hit
  const regions = content.regions.filter(r => keep.has(r.id))
  const nodeIndex = Object.fromEntries(Object.entries(content.nodeIndex).filter(([, v]) => keep.has(v.regionId)))
  const has = (n: string) => !!nodeIndex[n]
  const trainers = content.trainers.filter(t => keep.has(t.region))
  const trainerIds = new Set(trainers.map(t => t.id))
  const dropped = new Set(Object.entries(content.legends.regional).filter(([r]) => !keep.has(r)).flatMap(([, s]) => s))
  const out: ContentPack = {
    ...content,
    regions,
    nodeIndex,
    capitals: Object.fromEntries(Object.entries(content.capitals).filter(([r]) => keep.has(r))),
    connections: content.connections.filter(e => has(e.from) && has(e.to)),
    encounters: Object.fromEntries(Object.entries(content.encounters).filter(([n]) => has(n))),
    leagues: Object.fromEntries(Object.entries(content.leagues).filter(([r]) => keep.has(r))),
    trainers,
    rebels: content.rebels.filter(g => keep.has(g.region)),
    bosses: content.bosses.filter(b => !b.nodeId || has(b.nodeId)),
    quests: content.quests.filter(q => trainerIds.has(q.trainer)),
    legends: {
      ...content.legends,
      uprisingCandidates: content.legends.uprisingCandidates.filter(s => !dropped.has(s)),
      championCapture: content.legends.championCapture.filter(s => !dropped.has(s)),
    },
  }
  byKey.set(key, out)
  return out
}

/** The content a given game plays with. */
export const contentFor = (content: ContentPack, state: { factions: readonly { id: string }[] }): ContentPack => restrictContent(content, regionsOf(state))
