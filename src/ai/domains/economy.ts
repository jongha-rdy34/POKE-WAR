/**
 * AI-4 economy: building and node-level investment.
 *  - Each upgrade's utility = need × level falloff × A7c diminishing (the same building / node
 *    upgraded within investWindow months counts against it).
 *  - Needs: berry farm when upkeep outruns berry income; friendly shop when pokeballs run low;
 *    pokemon center when many are injured; defense when an enemy squad stands next to the home
 *    region; training ground and node levels as steady growth — urgent while reinforcing
 *    (losing streak or no battle for stallMonths): reinforcement raises the training ground's
 *    priority, but A7c diminishing still applies to it (CR3). The research lab is the quest
 *    domain's job while a quest needs it (A8); otherwise it is a low-priority building.
 */
import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState } from '../../core/types.ts'
import { buildingLevel, nextLevelCost, nodeLevelCost } from '../../systems/economy/buildings.ts'
import { adjacentNodes } from '../../systems/league/army.ts'
import { canBattle } from '../../systems/roster/recovery.ts'
import { maxHp } from '../../systems/roster/stats.ts'
import { diminishing, reinforcing } from '../memory.ts'
import type { Candidate, Generator } from '../plan.ts'
import { factionOf, tryCommand } from '../util.ts'

/** Monthly berries produced minus eaten (rough, public numbers). */
function berryMargin(s: GameState, f: Faction, content: ContentPack): number {
  const nodes = s.nodes.filter(n => n.owner === f.id).length
  const farm = content.balance.buildings['berry-farm']!.effect[buildingLevel(f, 'berry-farm') - 1] ?? 0
  return nodes * (content.balance.economy.nodeYield.berries ?? 0) + farm - f.pokemon.length * content.balance.economy.upkeep.berriesPerPokemon
}

function buildingNeed(s: GameState, f: Faction, building: string, content: ContentPack, reinforce: boolean): number {
  const pokemon = Math.max(1, f.pokemon.length)
  switch (building) {
    case 'berry-farm': {
      const margin = berryMargin(s, f, content)
      return margin < 0 ? 0.9 : margin < 20 ? 0.6 : 0.3
    }
    case 'friendly-shop': return (f.resources.pokeballs ?? 0) < 6 ? 0.7 : 0.4
    case 'pokemon-center': return (reinforce ? 0.25 : 0) + 0.35 + 0.4 * (f.pokemon.filter(p => !canBattle(p, s.turn) || p.hp < maxHp(content.species[p.species]!, p.level, content.balance) * 0.6).length / pokemon)
    case 'training-ground': return reinforce ? 1.2 : 0.55
    case 'defense': {
      const home = new Set(s.nodes.filter(n => n.regionId === f.id).map(n => n.id))
      const threatened = s.factions.some(o => o.id !== f.id && o.squads.some(q => !q.voyage && (home.has(q.nodeId) || adjacentNodes(q.nodeId, content).some(n => home.has(n)))))
      return threatened ? 0.7 : 0.2
    }
    case 'exchange': return f.pokemon.some(p => content.species[p.species]!.evolution.to.some(l => l.trigger === 'trade')) ? 0.45 : 0.15
    case 'research-lab': return 0.2
    default: return 0.2
  }
}

export const economy: Generator = (s, ctx) => {
  const f = factionOf(s, ctx.faction)
  const out: Candidate[] = []
  const reinforce = reinforcing(s, f.id, ctx.content)
  for (const building of Object.keys(ctx.content.balance.buildings).sort()) {
    const cost = nextLevelCost(f, building, ctx.content)
    if (!cost || f.badges < ctx.content.balance.buildings[building]!.unlockBadges) continue
    const level = buildingLevel(f, building)
    // A7c applies to every building (CR3); only the quest's research lab is exempt (quest.ts).
    const utility = buildingNeed(s, f, building, ctx.content, reinforce) * (1 - 0.08 * level) * diminishing(s, f.id, `building:${building}`, ctx.content)
    out.push({
      domain: 'economy', key: `build:${building}`, utility, cost: cost.pokedollar ?? 0,
      run: st => tryCommand(st, { type: 'upgrade-building', faction: f.id, building }, ctx.content),
    })
  }
  // Node levels: more encounter slots per month (steady growth), cheapest first via the falloff.
  const costs = ctx.content.balance.capture.nodeLevelCosts
  for (const n of s.nodes.filter(x => x.owner === f.id && (ctx.content.encounters[x.id]?.length ?? 0) > 0 && x.level - 1 < costs.length).sort((a, b) => a.level - b.level || (a.id < b.id ? -1 : 1)).slice(0, 3)) {
    out.push({
      domain: 'economy', key: `node:${n.id}`, utility: 0.4 * (1 - 0.15 * (n.level - 1)) * diminishing(s, f.id, `node:${n.id}`, ctx.content),
      cost: nodeLevelCost(f, n.level, ctx.content)?.pokedollar ?? 0,
      run: st => tryCommand(st, { type: 'upgrade-node', faction: f.id, nodeId: n.id }, ctx.content),
    })
  }
  return out
}
