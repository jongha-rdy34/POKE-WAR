/** economy: monthly production and berry upkeep (SPEC 자원, 안정도 50 미만 생산 −25%). */
import type { ContentPack } from '../../content/load.ts'
import type { Balance } from '../../content/schema.ts'
import type { Faction, GameState, NodeId, RegionId, Resources } from '../../core/types.ts'

export function addResources(a: Resources, b: Resources): Resources {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v
  return out
}

/** What one owned node produces per month before modifiers. */
export function nodeYield(nodeId: NodeId, content: ContentPack): Resources {
  const e = content.balance.economy
  const region = content.regions.find(r => r.id === content.nodeIndex[nodeId]?.regionId)
  if (!region) throw new Error(`nodeYield: unknown node "${nodeId}"`)
  return { ...e.nodeYield, [region.specialtyResource]: e.specialtyPerNode }
}

/** The faction's stability in a region (unrest, phase 5A); home default when not tracked yet. */
export function regionStability(faction: Faction, regionId: RegionId, content: ContentPack): number {
  return faction.stability[regionId] ?? (regionId === faction.id ? content.balance.economy.stability.start : content.balance.unrest.occupiedStart)
}

export function productionFactor(stability: number, balance: Balance): number {
  const s = balance.economy.stability
  return stability < s.lowThreshold ? 1 - s.lowPenalty : 1
}

/** Extra monthly production from buildings (filled in by the buildings module). */
export type BuildingYield = (faction: Faction, content: ContentPack) => Resources

/** One faction's income this month (also the UI's income preview). */
export function factionIncome(state: GameState, faction: Faction, content: ContentPack, buildingYield?: BuildingYield): Resources {
  // Sum fractional yields over all owned nodes, then round down once per resource.
  let raw: Resources = {}
  for (const node of state.nodes) {
    // Nodes held by a force (e.g. a hideout on an owned node) produce nothing.
    if (node.owner !== faction.id || state.rebellions.some(r => r.nodeId === node.id)) continue
    const factor = productionFactor(regionStability(faction, node.regionId, content), content.balance)
    const y = nodeYield(node.id, content)
    raw = addResources(raw, Object.fromEntries(Object.entries(y).map(([k, v]) => [k, v * factor])))
  }
  const gained = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Math.floor(v + 1e-9)]))
  // Giovanni (data: balance.trainers): pokedollar bonus every month, a pokeball bundle every N months.
  const T = content.balance.trainers[faction.trainerId] ?? {}
  if (T.monthlyPokedollarBonus) gained.pokedollar = Math.floor((gained.pokedollar ?? 0) * (1 + T.monthlyPokedollarBonus))
  if (T.pokeballBundleIntervalMonths && T.pokeballBundleSize && (state.turn + 1) % T.pokeballBundleIntervalMonths === 0) gained.pokeballs = (gained.pokeballs ?? 0) + T.pokeballBundleSize
  return buildingYield ? addResources(gained, buildingYield(faction, content)) : gained
}

export function collectIncome(state: GameState, content: ContentPack, buildingYield?: BuildingYield): GameState {
  const log = [...state.log]
  const factions = state.factions.map(f => {
    const gained = factionIncome(state, f, content, buildingYield)
    log.push({ turn: state.turn, type: 'income', faction: f.id, gained })
    return { ...f, resources: addResources(f.resources, gained) }
  })
  return { ...state, factions, log }
}

/** Berries per owned pokemon; never below zero, shortage is logged (stability effect: phase 5). */
export function payUpkeep(state: GameState, content: ContentPack): GameState {
  const per = content.balance.economy.upkeep.berriesPerPokemon
  const log = [...state.log]
  const factions = state.factions.map(f => {
    const need = f.pokemon.length * per
    const have = f.resources.berries ?? 0
    if (need <= have) return { ...f, resources: { ...f.resources, berries: have - need } }
    log.push({ turn: state.turn, type: 'berry-shortage', faction: f.id, missing: need - have })
    return { ...f, resources: { ...f.resources, berries: 0 } }
  })
  return { ...state, factions, log }
}
