/**
 * AI-7 military (plan-phase6 A3, A5, A6): squads, invasions, garrisons, rebels and uprisings,
 * capital defence; the truce and eligibility rules are enforced by the commands themselves.
 *  - Organize: the first squad is the strike squad (best ready pokemon); further squads take the
 *    next best, at least three each, up to the squad cap. Only when something can be fought.
 *  - Each squad: invade the adjacent target with the best value × predicted win chance (team
 *    picked against the scouted defenders — public data only, full HP (CR1, A9) — best tactic, A5), when the chance meets the war
 *    threshold and wars are not cooling down (A7b). Values: own capital 1.0, hideout against us
 *    0.95 (quest), own-region node 0.85, rebels against us 0.85, uprising 0.8 (great 0.9),
 *    enemy capital 0.7, other nodes 0.5; boss region nodes +0.15 when a quest boss lies there.
 *  - Otherwise step toward the best reachable frontier goal: value × this squad's estimated
 *    chance there − distance (back home first when the capital is lost, A6). During a truce other
 *    factions' nodes are worth nothing, so squads turn to the uprisings.
 *  - Garrison (A6): an occupied region whose stability is below garrisonBelow keeps one non-strike
 *    squad standing on one of its nodes (it only strikes inside that region).
 *  - Defence (SPEC-delta-playtest3 D2): own nodes next to an enemy squad (or the target of one at
 *    sea) are threatened, the capital first. A free squad walks to each unguarded threatened node
 *    and a squad standing on one stays there (it may still strike the enemy next to it). Retaking
 *    own-region nodes and striking enemy squads inside or next to our land use the lower
 *    defence threshold. While the capital is threatened or lost these actions are urgent (they
 *    ignore the military share cap, A7d).
 */
import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState, NodeId, Squad } from '../../core/types.ts'
import { scoutDefenders, scoutedInvasionSetup } from '../../systems/conquest/invade.ts'
import { seaNeighbours, squadCap } from '../../systems/conquest/squads.ts'
import { ownUnits } from '../../systems/battle/deploy.ts'
import { commandBlocker } from '../../systems/index.ts'
import { adjacentNodes } from '../../systems/league/army.ts'
import { canBattle } from '../../systems/roster/recovery.ts'
import { truceBetween } from '../../systems/unrest/uprising.ts'
import { availableBosses } from '../../systems/trainers/quests.ts'
import { caution, coolingDown, thresholdFor } from '../memory.ts'
import type { Candidate, Domain, Generator } from '../plan.ts'
import { estimateBattle, publicSeed } from '../strength.ts'
import { bestPlan, ordersFor, pickTeam } from '../team.ts'
import { byId, factionOf, ownerOf, readyMons, tryCommand } from '../util.ts'

const MIN_SQUAD = 3

const isUprising = (kind: string) => kind === 'uprising' || kind === 'great-uprising'

/** Own nodes an enemy squad stands next to (or sails to), capital first (D2). */
export function threatened(s: GameState, f: Faction, content: ContentPack): NodeId[] {
  const capital = content.capitals[f.id]
  const out = new Set<NodeId>()
  for (const x of s.factions) {
    if (x.id === f.id || x.defeated || truceBetween(s, x.id, f.id, content)) continue
    // Only a faction that may invade here is a threat: past the elite four, or the node lies in its region.
    const can = (n: NodeId) => x.league.eliteFourCleared || content.nodeIndex[n]!.regionId === x.id
    for (const q of x.squads) {
      const reach = q.voyage ? [q.voyage.to] : [...adjacentNodes(q.nodeId, content), ...seaNeighbours(q.nodeId, content)]
      for (const n of reach) if (ownerOf(s, n) === f.id && can(n)) out.add(n)
    }
  }
  return [...out].sort((a, b) => (a === capital ? -1 : b === capital ? 1 : byId(a, b)))
}

/** Is attacking `node` defence (D2): an own-region node held by another faction, or an enemy squad there next to our land? */
export function defensiveTarget(s: GameState, f: Faction, node: NodeId, content: ContentPack): boolean {
  const owner = ownerOf(s, node)
  if (!owner || owner === f.id) return false
  if (content.nodeIndex[node]!.regionId === f.id) return true
  const enemyHere = s.factions.some(x => x.id === owner && x.squads.some(q => q.nodeId === node && !q.voyage))
  return enemyHere && [...adjacentNodes(node, content), ...seaNeighbours(node, content)].some(n => ownerOf(s, n) === f.id)
}

/** The capital is threatened or lost: defence becomes urgent. */
const capitalAtRisk = (s: GameState, f: Faction, content: ContentPack) =>
  ownerOf(s, content.capitals[f.id]!) !== f.id || threatened(s, f, content)[0] === content.capitals[f.id]

/** How much taking `node` is worth to `f` (0 = not a target), and which domain it serves. */
export function targetValue(s: GameState, f: Faction, node: NodeId, content: ContentPack): { value: number; domain: Domain } {
  const owner = ownerOf(s, node)
  const force = s.rebellions.find(r => r.nodeId === node)
  const region = content.nodeIndex[node]!.regionId
  const bossRegions = new Set(availableBosses(s, f.id, content).map(b => content.nodeIndex[b.nodeId]!.regionId))
  const bonus = bossRegions.has(region) && region !== f.id ? 0.15 : 0
  if (force?.kind === 'hideout') return force.against === f.id ? { value: 0.95, domain: 'quest' } : { value: 0, domain: 'military' }
  if (owner === f.id) return { value: 0, domain: 'military' }
  // Uprising truce (U8, playtest-2 U): those factions' nodes cannot be attacked, so they are not goals.
  if (owner !== null && !force && truceBetween(s, f.id, owner, content)) return { value: 0, domain: 'military' }
  // An uprising no squad of ours can get next to is no goal (playtest-2 U).
  if (force && isUprising(force.kind) && !reachableBy(s, f, node, content)) return { value: 0, domain: 'military' }
  if (content.capitals[f.id] === node) return { value: 1, domain: 'military' }
  if (force && force.against === f.id && force.kind === 'rebels') return { value: 0.85, domain: 'military' }
  if (force && isUprising(force.kind)) return { value: force.kind === 'great-uprising' ? 0.9 : 0.8, domain: 'military' }
  if (region === f.id) return { value: 0.85, domain: 'military' }
  if (Object.values(content.capitals).includes(node)) return { value: 0.7 + bonus, domain: 'military' }
  return { value: 0.5 + bonus, domain: 'military' }
}

/** `f` holds a node next to `node` (a squad can walk there and attack). */
function reachableBy(s: GameState, f: Faction, node: NodeId, content: ContentPack): boolean {
  return [...adjacentNodes(node, content), ...seaNeighbours(node, content)].some(n => ownerOf(s, n) === f.id && !s.rebellions.some(r => r.nodeId === n))
}

/** Something the faction may fight now: own-region losses, forces it may attack, or (after the elite four) anything. */
function hasWork(s: GameState, f: Faction, content: ContentPack): boolean {
  if (f.league.eliteFourCleared) return true
  if (s.nodes.some(n => n.regionId === f.id && n.owner !== f.id)) return true
  if (threatened(s, f, content).length) return true
  return s.rebellions.some(r => r.against === f.id || (isUprising(r.kind) && reachableBy(s, f, r.nodeId, content)))
}

function garrisonRegions(s: GameState, f: Faction, content: ContentPack): string[] {
  return Object.entries(f.stability).filter(([r, v]) => r !== f.id && v < content.balance.ai.garrisonBelow && s.nodes.some(n => n.owner === f.id && n.regionId === r)).map(([r]) => r).sort()
}

/** Squads standing guard in a low-stability occupied region (one per region, not the strike squad). */
function garrisonSquads(s: GameState, f: Faction, content: ContentPack): Map<string, string> {
  const out = new Map<string, string>()
  for (const region of garrisonRegions(s, f, content)) {
    const sq = f.squads.slice(1).find(q => !q.voyage && content.nodeIndex[q.nodeId]?.regionId === region && ![...out.values()].includes(q.id))
    if (sq) out.set(region, sq.id)
  }
  return out
}

/**
 * While the league still has open gyms in its territory (or a quest boss to reach), the first squad
 * is the league squad (league.ts / quest.ts move and refill it); the military fights with the rest.
 */
export function leagueBusy(s: GameState, f: Faction, content: ContentPack): boolean {
  const L = content.leagues[f.id]
  const gyms = !!L && !f.league.champion && L.gyms.some(g => !f.league.gymsBeaten.includes(g.id) && f.badges >= g.unlockBadges && ownerOf(s, g.nodeId) === f.id)
  return gyms || availableBosses(s, f.id, content).length > 0
}

function organize(s: GameState, faction: string, content: ContentPack): GameState | null {
  let st = s
  const max = content.balance.conquest.maxSquadSize
  const f = factionOf(st, faction)
  const best = readyMons(st, f).slice(0, max)
  const strike = leagueBusy(st, f, content) ? undefined : f.squads[0]
  if (strike && !strike.voyage && best.length >= MIN_SQUAD) {
    // Take the strike squad's picks out of the other squads first (an emptied squad is disbanded).
    for (const q of f.squads.slice(1)) {
      if (q.voyage) continue
      const keep = q.pokemonIds.filter(id => !best.some(b => b.id === id))
      if (keep.length === q.pokemonIds.length) continue
      st = (keep.length
        ? tryCommand(st, { type: 'set-squad', faction, squadId: q.id, pokemonIds: keep }, content)
        : tryCommand(st, { type: 'disband-squad', faction, squadId: q.id }, content)) ?? st
    }
    const ids = best.filter(b => !factionOf(st, faction).squads.slice(1).some(q => q.pokemonIds.includes(b.id))).map(b => b.id)
    if (ids.length >= MIN_SQUAD && ids.join() !== strike.pokemonIds.join()) st = tryCommand(st, { type: 'set-squad', faction, squadId: strike.id, pokemonIds: ids }, content) ?? st
  }
  const g = factionOf(st, faction)
  const taken = new Set(g.squads.flatMap(q => q.pokemonIds))
  const free = readyMons(st, g).filter(p => !taken.has(p.id))
  for (let i = g.squads.length; i < squadCap(g, content) && free.length >= MIN_SQUAD; i++) {
    st = tryCommand(st, { type: 'form-squad', faction, pokemonIds: free.splice(0, Math.min(max, 6)).map(p => p.id) }, content) ?? st
  }
  return st === s ? null : st
}

/** Frontier goals reachable through own nodes from `from`: first non-own neighbour per path, with distance. */
function frontier(s: GameState, f: Faction, from: NodeId, content: ContentPack): { goal: NodeId; via: NodeId; dist: number }[] {
  const out: { goal: NodeId; via: NodeId; dist: number }[] = []
  const first = new Map<NodeId, NodeId>([[from, from]])
  const dist = new Map<NodeId, number>([[from, 0]])
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()!
    for (const n of [...adjacentNodes(cur, content), ...seaNeighbours(cur, content)].sort(byId)) {
      if (first.has(n)) continue
      const step = cur === from ? n : first.get(cur)!
      const blocked = s.rebellions.some(r => r.nodeId === n)
      if (ownerOf(s, n) === f.id && !blocked) {
        first.set(n, step)
        dist.set(n, dist.get(cur)! + 1)
        queue.push(n)
      } else if (cur !== from) out.push({ goal: n, via: step, dist: dist.get(cur)! })
    }
  }
  return out
}

function squadCandidates(s: GameState, f: Faction, sq: Squad, guardRegion: string | null, ctx: Parameters<Generator>[1]): Candidate[] {
  const content = ctx.content
  const out: Candidate[] = []
  const mons = sq.pokemonIds.map(id => f.pokemon.find(p => p.id === id)!).filter(p => p && canBattle(p, s.turn))
  if (!mons.length) return out
  const threshold = thresholdFor(s, f.id, 'war', content)
  const defenseThreshold = Math.min(threshold, content.balance.ai.defense.threshold)
  const urgent = capitalAtRisk(s, f, content)
  const cooling = coolingDown(s, f.id, 'war', content)
  const near = [...new Set([...adjacentNodes(sq.nodeId, content), ...seaNeighbours(sq.nodeId, content)])].sort(byId)
  for (const target of near) {
    const { value, domain } = targetValue(s, f, target, content)
    if (value <= 0 || cooling) continue
    if (guardRegion && content.nodeIndex[target]!.regionId !== guardRegion) continue
    const enemy = scoutDefenders(s, target, content).members.map(m => m.species)
    const team = pickTeam(mons, content.balance.battle.grids.war!.maxUnits, enemy, content)
    const units = ordersFor(team, 'war', content)
    const probe = { type: 'invade' as const, faction: f.id, squadId: sq.id, target, tactic: 'aggressive' as const, units }
    if (commandBlocker(s, probe, content) !== null) continue
    const plan = bestPlan(t => scoutedInvasionSetup(s, f.id, target, t, ownUnits(s, f.id, units), content), content, publicSeed(s.seed, s.turn, f.id, sq.id, target), ctx.budget, caution(s, f.id, 'war', content) > 0)
    const defending = defensiveTarget(s, f, target, content)
    if (plan.p < (defending ? defenseThreshold : threshold)) continue
    out.push({
      domain, key: `sq:${sq.id}:invade:${target}`, utility: 0.3 + 0.6 * value * plan.p + (defending ? 0.1 : 0),
      run: st => tryCommand(st, { ...probe, tactic: plan.tactic }, content),
      ...(defending && urgent ? { urgent: true } : {}),
    })
  }
  if (guardRegion) return out
  // D2: a squad standing on a threatened node holds it (no move away).
  if (threatened(s, f, content).includes(sq.nodeId)) return out
  // Move: home to a lost or threatened capital first, else toward the most valuable frontier.
  const capital = content.capitals[f.id]!
  const capitalLost = ownerOf(s, capital) !== f.id
  // Goals: value × this squad's estimated chance there (so weak squads do not chase strong forces), minus distance.
  const chance = (goal: NodeId) => {
    const enemy = scoutDefenders(s, goal, content).members.map(m => m.species)
    const units = ordersFor(pickTeam(mons, content.balance.battle.grids.war!.maxUnits, enemy, content), 'war', content)
    return estimateBattle(scoutedInvasionSetup(s, f.id, goal, 'aggressive', ownUnits(s, f.id, units), content), content).p
  }
  const goals = frontier(s, f, sq.nodeId, content)
    .map(g => ({ ...g, value: capitalLost && g.goal === capital ? 1.2 : targetValue(s, f, g.goal, content).value }))
    .filter(g => g.value > 0)
    .map(g => ({ ...g, score: g.value * chance(g.goal) - 0.03 * g.dist }))
    .filter(g => g.score > 0.15)
    .sort((a, b) => b.score - a.score || byId(a.goal, b.goal))
  const goal = goals[0]
  if (goal && goal.via !== sq.nodeId) {
    out.push({
      domain: 'military', key: `sq:${sq.id}:move:${goal.via}`, utility: Math.min(0.6, 0.2 + 0.3 * goal.score),
      run: st => tryCommand(st, { type: 'move-squad', faction: f.id, squadId: sq.id, to: goal.via }, content),
    })
  }
  return out
}

export const military: Generator = (s, ctx) => {
  const content = ctx.content
  const f = factionOf(s, ctx.faction)
  if (!hasWork(s, f, content) && !s.rebellions.some(r => r.kind === 'hideout' && r.against === f.id)) return []
  const out: Candidate[] = [{ domain: 'military', key: `organize:${s.turn}`, utility: f.squads.length ? 0.3 : 0.7, run: st => organize(st, f.id, content) }]
  const guards = garrisonSquads(s, f, content)
  const busy = leagueBusy(s, f, content)
  for (const [i, sq] of f.squads.entries()) {
    if (sq.voyage || sq.movedTurn === s.turn || (busy && i === 0)) continue
    const region = [...guards.entries()].find(([, id]) => id === sq.id)?.[0] ?? null
    out.push(...squadCandidates(s, f, sq, region, ctx))
  }
  // D2: a free squad walks to each unguarded threatened node (capital first).
  const urgent = capitalAtRisk(s, f, content)
  const used = new Set<string>()
  for (const node of threatened(s, f, content)) {
    if (f.squads.some(q => q.nodeId === node && !q.voyage)) continue
    const spare = f.squads.filter((q, i) => !q.voyage && q.movedTurn !== s.turn && !(busy && i === 0) && !used.has(q.id) && !threatened(s, f, content).includes(q.nodeId) && ![...guards.values()].includes(q.id))
      .map(q => ({ q, via: q.nodeId === node ? null : frontierStep(s, f, q.nodeId, node, content) }))
      .filter(x => x.via)[0]
    if (!spare) continue
    used.add(spare.q.id)
    out.push({
      domain: 'military', key: `defend:${node}:${spare.q.id}`, utility: content.balance.ai.defense.utility + (node === content.capitals[f.id] ? 0.1 : 0),
      run: st => tryCommand(st, { type: 'move-squad', faction: f.id, squadId: spare.q.id, to: spare.via! }, content),
      ...(urgent ? { urgent: true } : {}),
    })
  }
  // A6: send a spare squad to an unguarded low-stability occupied region.
  for (const region of garrisonRegions(s, f, content)) {
    if (guards.has(region)) continue
    const spare = f.squads.slice(1).find(q => !q.voyage && q.movedTurn !== s.turn && ![...guards.values()].includes(q.id))
    const dest = s.nodes.filter(n => n.owner === f.id && n.regionId === region).map(n => n.id).sort()[0]
    if (!spare || !dest) continue
    const via = frontierStep(s, f, spare.nodeId, dest, content)
    if (via) out.push({ domain: 'military', key: `garrison:${region}:${spare.id}`, utility: 0.5, run: st => tryCommand(st, { type: 'move-squad', faction: f.id, squadId: spare.id, to: via }, content) })
  }
  return out
}

/** First step through own nodes from `from` to `dest` (an own node). */
function frontierStep(s: GameState, f: Faction, from: NodeId, dest: NodeId, content: ContentPack): NodeId | null {
  const prev = new Map<NodeId, NodeId>([[from, from]])
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()!
    if (cur === dest) break
    for (const n of [...adjacentNodes(cur, content), ...seaNeighbours(cur, content)].sort(byId)) {
      if (prev.has(n) || ownerOf(s, n) !== f.id || s.rebellions.some(r => r.nodeId === n)) continue
      prev.set(n, cur)
      queue.push(n)
    }
  }
  if (!prev.has(dest) || dest === from) return null
  let node = dest
  while (prev.get(node) !== from) node = prev.get(node)!
  return node
}
