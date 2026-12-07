/**
 * economy: home-node buildings (SPEC 건물). Levels 1..N (N = costs length in balance),
 * gated by badge count. Effect value per level, interpreted by the reading system:
 *  - pokemon-center: extra monthly HP recovery (fraction of max HP)   → roster/recovery
 *  - berry-farm: berries per month                                     → buildingYield
 *  - friendly-shop: pokeballs per month                                → buildingYield
 *  - training-ground: exp fraction of next level for idle pokemon       → roster/training
 *  - defense: defense modifier at the home node                         → conquest (phase 4)
 *  - research-lab: research level for trainer quests                    → trainers (phase 5)
 *  - exchange: trade-evolution cost multiplier (enables trade evolution)→ roster/evolution
 */
import type { ContentPack } from '../../content/load.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, Faction, Resources } from '../../core/types.ts'

export function buildingLevel(faction: Faction, building: string): number {
  return faction.buildings[building] ?? 0
}

/** Effect value for the faction's current level, 0 when not built. */
export function buildingEffect(faction: Faction, building: string, content: ContentPack): number {
  const level = buildingLevel(faction, building)
  return level === 0 ? 0 : (content.balance.buildings[building]?.effect[level - 1] ?? 0)
}

export function buildingYield(faction: Faction, content: ContentPack): Resources {
  const out: Resources = {}
  const berries = buildingEffect(faction, 'berry-farm', content)
  const balls = buildingEffect(faction, 'friendly-shop', content)
  if (berries) out.berries = berries
  if (balls) out.pokeballs = balls
  return out
}

export function canAfford(have: Resources, cost: Resources): boolean {
  return Object.entries(cost).every(([k, v]) => (have[k] ?? 0) >= v)
}

export function payCost(have: Resources, cost: Resources): Resources {
  const out = { ...have }
  for (const [k, v] of Object.entries(cost)) out[k] = (out[k] ?? 0) - v
  return out
}

/** Cost of the next level, or null at max level / unknown building. */
export function nextLevelCost(faction: Faction, building: string, content: ContentPack): Resources | null {
  return content.balance.buildings[building]?.costs[buildingLevel(faction, building)] ?? null
}

type Upgrade = Extract<Command, { type: 'upgrade-building' }>

export const upgradeBuilding: CommandHandler<Upgrade> = {
  validate(state, cmd, content) {
    const faction = state.factions.find(f => f.id === cmd.faction)!
    const def = content.balance.buildings[cmd.building]
    if (!def) return `unknown building "${cmd.building}"`
    if (faction.badges < def.unlockBadges) return `needs ${def.unlockBadges} badge(s) (has ${faction.badges})`
    const cost = nextLevelCost(faction, cmd.building, content)
    if (!cost) return `already at max level ${def.costs.length}`
    const home = state.nodes.find(n => n.id === faction.homeNodeId)
    if (home?.owner !== faction.id) return 'home node is not controlled'
    if (!canAfford(faction.resources, cost)) return 'not enough resources'
    return null
  },
  apply(state, cmd, content) {
    let level = 0
    const factions = state.factions.map(f => {
      if (f.id !== cmd.faction) return f
      level = buildingLevel(f, cmd.building) + 1
      return { ...f, resources: payCost(f.resources, nextLevelCost(f, cmd.building, content)!), buildings: { ...f.buildings, [cmd.building]: level } }
    })
    return { ...state, factions, log: [...state.log, { turn: state.turn, type: 'building-upgraded', faction: cmd.faction, building: cmd.building, level }] }
  },
}


/**
 * playtest-7 C3: research-lab effects. A faction whose region sets `researchNodeDiscount` (Hoenn,
 * whose specialty is the evolution stone) gets cheaper node upgrades instead of a cheaper stone
 * alternative.
 */
/** playtest-7 C3 at a given research-lab level (Codex #10 N5: the building preview uses these too). */
export function researchNodeDiscountAt(factionId: string, labLevel: number, content: ContentPack): number {
  return (content.balance.regions[factionId]?.researchNodeDiscount ?? 0) * labLevel
}
export function stoneAlternativePriceAt(factionId: string, labLevel: number, content: ContentPack): number {
  const E = content.balance.evolution
  if (content.balance.regions[factionId]?.researchNodeDiscount) return E.stoneAlternativePokedollar
  return Math.max(0, E.stoneAlternativePokedollar - E.stoneAlternativeDiscountPerResearchLevel * labLevel)
}
export function researchNodeDiscount(faction: Faction, content: ContentPack): number {
  return researchNodeDiscountAt(faction.id, buildingLevel(faction, 'research-lab'), content)
}
export function stoneAlternativePrice(faction: Faction, content: ContentPack): number {
  return stoneAlternativePriceAt(faction.id, buildingLevel(faction, 'research-lab'), content)
}
/** Cost to raise a node from `level` (undefined at the top level), after the research discount. */
export function nodeLevelCost(faction: Faction, level: number, content: ContentPack): Resources | undefined {
  const base = content.balance.capture.nodeLevelCosts[level - 1]
  if (!base) return undefined
  const k = 1 - researchNodeDiscount(faction, content)
  return Object.fromEntries(Object.entries(base).map(([r, v]) => [r, Math.round((v ?? 0) * k)]))
}
