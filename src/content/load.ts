/**
 * Pure content-pack parser: validates raw JSON (schema + cross references)
 * and builds lookup indices. I/O lives elsewhere (scripts/lib, ui).
 */
import { z } from 'zod'
import {
  Balance, BuildingDef, Connections, League, Encounters, Move, MoveOverrides, MovesByType, Region, ResourceDef,
  Legends, LegendMoves, Quest, RebelGroup, SpecialBoss, Species, Trainer,
  Rewards, type Edge, type RegionNode,
} from './schema.ts'

export interface RawContentPack {
  species: unknown
  /** Hand-made species outside PokeAPI (partner Pikachu). */
  customSpecies?: unknown
  /** Rebel groups (phase 5A); absent = none. */
  rebels?: unknown
  /** Legend roles (phase 5B); absent = none. */
  legends?: unknown
  /** Special bosses and trainer quests (phase 5C); absent = none. */
  bosses?: unknown
  quests?: unknown
  /** Legend signature moves (phase 12); absent = none. */
  legendMoves?: unknown
  /** playtest-7 C1: gift and fossil pokemon added at their original home node (content/gift-encounters.json). */
  gifts?: unknown
  /** Phase 15: picked rewards (content/rewards.json). */
  rewards?: unknown
  moves: unknown
  movesByType: unknown
  moveOverrides: unknown
  resources: unknown
  buildings: unknown
  regions: unknown[]
  connections: unknown
  encounters: unknown
  trainers: unknown[]
  leagues: unknown[]
  balance: unknown
}

export interface ContentPack {
  species: Record<string, Species>
  moves: Record<string, Move>
  movesByType: MovesByType
  moveOverrides: MoveOverrides
  resources: ResourceDef[]
  buildings: BuildingDef[]
  regions: Region[]
  connections: Edge[]
  encounters: Encounters
  trainers: Trainer[]
  /** regionId → league. */
  leagues: Record<string, League>
  balance: Balance
  /** nodeId → node + owning region. */
  nodeIndex: Record<string, { node: RegionNode; regionId: string }>
  /** regionId → capital nodeId. */
  capitals: Record<string, string>
  rebels: RebelGroup[]
  legends: Legends
  bosses: SpecialBoss[]
  quests: Quest[]
  legendMoves: LegendMoves
  rewards: Rewards
}

export class ContentError extends Error {
  readonly issues: string[]
  constructor(issues: string[]) {
    super(`Invalid content pack:\n${issues.map(i => `  - ${i}`).join('\n')}`)
    this.name = 'ContentError'
    this.issues = issues
  }
}

function formatPath(root: string, path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, key) => (typeof key === 'number' ? `${acc}[${key}]` : `${acc}.${String(key)}`), root)
}

export function parseContentPack(raw: RawContentPack): ContentPack {
  const issues: string[] = []

  function check<T>(schema: z.ZodType<T>, value: unknown, root: string): T | undefined {
    const r = schema.safeParse(value)
    if (r.success) return r.data
    for (const issue of r.error.issues) issues.push(`${formatPath(root, issue.path)}: ${issue.message}`)
    return undefined
  }

  const speciesList = [
    ...(check(z.array(Species), raw.species, 'species') ?? []),
    ...(raw.customSpecies === undefined ? [] : (check(z.array(Species), raw.customSpecies, 'customSpecies') ?? [])),
  ]
  const moveList = check(z.array(Move), raw.moves, 'moves') ?? []
  const movesByType = check(MovesByType, raw.movesByType, 'movesByType') ?? {}
  const moveOverrides = check(MoveOverrides, raw.moveOverrides, 'moveOverrides') ?? { moves: {}, species: {} }
  const resources = check(z.array(ResourceDef), raw.resources, 'resources') ?? []
  const buildings = check(z.array(BuildingDef), raw.buildings, 'buildings') ?? []
  const regions = raw.regions.map((r, i) => check(Region, r, `regions[${i}]`)).filter(r => r !== undefined)
  const connections = check(Connections, raw.connections, 'connections') ?? []
  const generatedEncounters = check(Encounters, raw.encounters, 'encounters') ?? {}
  const gifts = raw.gifts === undefined ? { nodes: {} } : (check(GiftEncounters, raw.gifts, 'gifts') ?? { nodes: {} })
  const trainers = raw.trainers.map((t, i) => check(Trainer, t, `trainers[${i}]`)).filter(t => t !== undefined)
  const leagueList = raw.leagues.map((l, i) => check(League, l, `leagues[${i}]`)).filter(l => l !== undefined)
  const balance = check(Balance, raw.balance, 'balance')
  const encounters = balance ? withGifts(generatedEncounters, gifts, balance.capture.giftEncounterPercent) : generatedEncounters
  const rebels = raw.rebels === undefined ? [] : (check(z.array(RebelGroup), raw.rebels, 'rebels') ?? [])
  const noLegends: Legends = { uprisingCandidates: [], championCapture: [], regional: {} }
  const legends: Legends = raw.legends === undefined ? noLegends : (check(Legends, raw.legends, 'legends') ?? noLegends)
  const bosses = raw.bosses === undefined ? [] : (check(z.array(SpecialBoss), raw.bosses, 'bosses') ?? [])
  const quests = raw.quests === undefined ? [] : (check(z.array(Quest), raw.quests, 'quests') ?? [])
  const legendMoves: LegendMoves = raw.legendMoves === undefined ? {} : (check(LegendMoves, raw.legendMoves, 'legendMoves') ?? {})

  // Abort before cross-reference checks if shapes are wrong (avoids noisy follow-ups).
  if (issues.length > 0 || !balance) throw new ContentError(issues)

  const species = indexUnique(speciesList, 'species', issues)
  const moves = indexUnique(moveList, 'moves', issues)
  const resourceIds = new Set(resources.map(r => r.id))
  const nodeIndex: ContentPack['nodeIndex'] = {}
  const capitals: Record<string, string> = {}

  for (const s of speciesList) {
    s.evolution.to.forEach((link, j) => {
      if (!species[link.species]) issues.push(`species.${s.id}.evolution.to[${j}].species: unknown species "${link.species}"`)
    })
    if (s.evolution.from && !species[s.evolution.from]) issues.push(`species.${s.id}.evolution.from: unknown species "${s.evolution.from}"`)
  }

  for (const [type, row] of Object.entries(movesByType)) {
    for (const cls of ['physical', 'special'] as const) {
      row?.[cls].forEach((id, j) => { if (id !== null && !moves[id]) issues.push(`movesByType.${type}.${cls}[${j}]: unknown move "${id}"`) })
    }
  }
  for (const [sid, list] of Object.entries(legendMoves)) {
    if (!species[sid]) issues.push(`legendMoves.${sid}: unknown species "${sid}"`)
    list.forEach((m, j) => {
      if ('ref' in m) { if (!moves[m.ref]) issues.push(`legendMoves.${sid}[${j}].ref: unknown move "${m.ref}"`) }
      else if (moves[m.id]) issues.push(`legendMoves.${sid}[${j}].id: "${m.id}" is already a move id`)
    })
  }
  for (const id of Object.keys(moveOverrides.moves)) {
    if (!moves[id]) issues.push(`moveOverrides.moves.${id}: unknown move "${id}"`)
  }
  for (const [sid, ids] of Object.entries(moveOverrides.species)) {
    if (!species[sid]) issues.push(`moveOverrides.species.${sid}: unknown species "${sid}"`)
    ids.forEach((id, j) => { if (!moves[id]) issues.push(`moveOverrides.species.${sid}[${j}]: unknown move "${id}"`) })
  }

  regions.forEach((region, i) => {
    const at = `regions[${i}]`
    if (!resourceIds.has(region.specialtyResource)) issues.push(`${at}.specialtyResource: unknown resource "${region.specialtyResource}"`)
    for (const node of region.nodes) {
      if (nodeIndex[node.id]) issues.push(`${at}.nodes: duplicate node id "${node.id}"`)
      nodeIndex[node.id] = { node, regionId: region.id }
    }
    const caps = region.nodes.filter(n => n.capital)
    if (caps.length !== 1) issues.push(`${at}: must have exactly one capital node (found ${caps.length})`)
    else capitals[region.id] = caps[0]!.id
    if (!region.nodes.some(n => n.port)) issues.push(`${at}: must have at least one port node`)
    region.edges.forEach((e, j) => {
      for (const end of ['from', 'to'] as const) {
        if (!region.nodes.some(n => n.id === e[end])) issues.push(`${at}.edges[${j}].${end}: unknown node "${e[end]}" in region ${region.id}`)
      }
    })
  })

  connections.forEach((e, j) => {
    for (const end of ['from', 'to'] as const) {
      if (!nodeIndex[e[end]]) issues.push(`connections[${j}].${end}: unknown node "${e[end]}"`)
    }
    const a = nodeIndex[e.from]
    const b = nodeIndex[e.to]
    if (a && b && a.regionId === b.regionId) issues.push(`connections[${j}]: must link two different regions`)
    if (e.kind === 'sea' && a && b && !(a.node.port && b.node.port)) issues.push(`connections[${j}]: sea links must join two port nodes`)
  })
  // playtest-7 C7 (permanent rule): no route ever joins two capitals directly — within or across regions.
  const capitalIds = new Set(Object.values(capitals))
  connections.forEach((e, j) => {
    if (capitalIds.has(e.from) && capitalIds.has(e.to)) issues.push(`connections[${j}]: must not join two capitals ("${e.from}" – "${e.to}")`)
  })
  regions.forEach((region, i) => region.edges.forEach((e, j) => {
    if (capitalIds.has(e.from) && capitalIds.has(e.to)) issues.push(`regions[${i}].edges[${j}]: must not join two capitals ("${e.from}" – "${e.to}")`)
  }))

  for (const nodeId of Object.keys(nodeIndex)) {
    if (!encounters[nodeId]?.length) issues.push(`encounters.${nodeId}: missing encounter table for node "${nodeId}"`)
  }
  for (const [nodeId, table] of Object.entries(encounters)) {
    if (!nodeIndex[nodeId]) issues.push(`encounters.${nodeId}: unknown node "${nodeId}"`)
    table.forEach((e, j) => { if (!species[e.species]) issues.push(`encounters.${nodeId}[${j}].species: unknown species "${e.species}"`) })
  }

  const regionIds = new Set(regions.map(r => r.id))
  trainers.forEach((t, i) => {
    if (!regionIds.has(t.region)) issues.push(`trainers[${i}].region: unknown region "${t.region}"`)
    if (t.startNodeId && nodeIndex[t.startNodeId]?.regionId !== t.region) {
      issues.push(`trainers[${i}].startNodeId: "${t.startNodeId}" is not a node of region "${t.region}"`)
    }
    for (const sid of [...t.starters.fixed, ...t.starters.choice, ...t.quest.reward]) {
      if (!species[sid]) issues.push(`trainers[${i}].starters/reward: unknown species "${sid}"`)
    }
  })

  const buildingIds = new Set(buildings.map(b => b.id))
  for (const b of buildings) if (!balance.buildings[b.id]) issues.push(`balance.buildings.${b.id}: missing tuning for building "${b.id}"`)
  for (const [id, b] of Object.entries(balance.buildings)) {
    if (!buildingIds.has(id)) issues.push(`balance.buildings.${id}: unknown building "${id}"`)
    b.costs.forEach((cost, j) => {
      for (const r of Object.keys(cost)) if (!resourceIds.has(r)) issues.push(`balance.buildings.${id}.costs[${j}].${r}: unknown resource "${r}"`)
    })
  }

  balance.capture.nodeLevelCosts.forEach((cost, j) => {
    for (const r of Object.keys(cost)) if (!resourceIds.has(r)) issues.push(`balance.capture.nodeLevelCosts[${j}].${r}: unknown resource "${r}"`)
  })
  if (!resourceIds.has(balance.roster.rareCandyResource)) issues.push(`balance.roster.rareCandyResource: unknown resource "${balance.roster.rareCandyResource}"`)
  if (!resourceIds.has(balance.evolution.stoneResource)) issues.push(`balance.evolution.stoneResource: unknown resource "${balance.evolution.stoneResource}"`)

  for (const id of Object.keys(balance.start.resources)) {
    if (!resourceIds.has(id)) issues.push(`balance.start.resources.${id}: unknown resource "${id}"`)
  }

  const leagues: Record<string, League> = {}
  leagueList.forEach((l, i) => {
    const at = `leagues[${i}]`
    if (!regionIds.has(l.region)) issues.push(`${at}.region: unknown region "${l.region}"`)
    leagues[l.region] = l
    const speciesIn = (id: string, where: string) => { if (!species[id]) issues.push(`${where}: unknown species "${id}"`) }
    const entry = (e: League['eliteFour'][number]['team'][number], where: string) => {
      if (typeof e === 'string') speciesIn(e, where)
      else if ('oneOf' in e) e.oneOf.forEach(x => speciesIn(x, where))
      else if ('species' in e) speciesIn(e.species, where)
      else Object.entries(e.counterStarter).forEach(([k, v]) => { speciesIn(k, where); speciesIn(v, where) })
    }
    const seenNodes = new Set<string>()
    l.gyms.forEach((g, j) => {
      if (nodeIndex[g.nodeId]?.regionId !== l.region) issues.push(`${at}.gyms[${j}].nodeId: "${g.nodeId}" is not a node of ${l.region}`)
      if (seenNodes.has(g.nodeId)) issues.push(`${at}.gyms[${j}].nodeId: two gyms on "${g.nodeId}"`)
      seenNodes.add(g.nodeId)
      for (const tier of [g.tiers, ...Object.values(g.leaderByTrainer ?? {}).map(o => o.tiers)]) {
        for (const list of [tier.early, tier.mid, tier.late]) list?.forEach(x => speciesIn(x, `${at}.gyms[${j}]`))
      }
    })
    l.eliteFour.forEach((m, j) => m.team.forEach(e => entry(e, `${at}.eliteFour[${j}]`)))
    for (const [tid, c] of Object.entries(l.champions)) {
      if (!trainers.some(t => t.id === tid && t.region === l.region)) issues.push(`${at}.champions.${tid}: not a trainer of ${l.region}`)
      c.team.forEach(e => entry(e, `${at}.champions.${tid}`))
    }
    for (const t of trainers.filter(t => t.region === l.region)) {
      if (!l.champions[t.id]) issues.push(`${at}.champions: missing champion for trainer "${t.id}"`)
    }
  })

  if (issues.length > 0) throw new ContentError(issues)
  rebels.forEach((g, i) => {
    if (!regions.some(r => r.id === g.region)) issues.push(`rebels[${i}].region: unknown region "${g.region}"`)
    g.species.forEach((sp, j) => { if (!species[sp]) issues.push(`rebels[${i}].species[${j}]: unknown species "${sp}"`) })
    for (const t of [...(g.onlyTrainers ?? []), ...(g.excludeTrainers ?? [])]) if (!trainers.some(x => x.id === t)) issues.push(`rebels[${i}]: unknown trainer "${t}"`)
  })
  legends.championCapture.forEach((sp, j) => { if (!species[sp]) issues.push(`legends.championCapture[${j}]: unknown species "${sp}"`) })
  bosses.forEach((b, i) => {
    if (b.nodeId && !nodeIndex[b.nodeId]) issues.push(`bosses[${i}].nodeId: unknown node "${b.nodeId}"`)
    for (const e of b.team) for (const sp of typeof e === 'string' ? [e] : 'oneOf' in e ? e.oneOf : 'species' in e ? [e.species] : Object.values(e.counterStarter)) if (!species[sp]) issues.push(`bosses[${i}].team: unknown species "${sp}"`)
  })
  const drops = new Set(bosses.flatMap(b => (b.drops ? [b.drops] : [])))
  quests.forEach((q, i) => {
    if (!trainers.some(t => t.id === q.trainer)) issues.push(`quests[${i}].trainer: unknown trainer "${q.trainer}"`)
    if (q.reward !== undefined && !species[q.reward]) issues.push(`quests[${i}].reward: unknown species "${q.reward}"`)
    q.steps.forEach((st, j) => {
      if (st.type === 'defeat-bosses') for (const b of st.bosses) if (!bosses.some(x => x.id === b)) issues.push(`quests[${i}].steps[${j}]: unknown boss "${b}"`)
      if (st.type === 'offer-item' && !drops.has(st.item)) issues.push(`quests[${i}].steps[${j}]: no boss drops "${st.item}"`)
      if (st.type === 'forced-hideouts') {
        if (!rebels.some(g => g.id === st.group)) issues.push(`quests[${i}].steps[${j}]: unknown rebel group "${st.group}"`)
        for (const n of st.nodes) if (!nodeIndex[n]) issues.push(`quests[${i}].steps[${j}]: unknown node "${n}"`)
      }
    })
  })
  legends.uprisingCandidates.forEach((sp, j) => { if (!species[sp]) issues.push(`legends.uprisingCandidates[${j}]: unknown species "${sp}"`) })
  if (issues.length > 0) throw new ContentError(issues)

  const rewards: Rewards = raw.rewards === undefined ? { substitutePokedollar: 0, milestones: {}, trials: {} } : (check(Rewards, raw.rewards, 'rewards') ?? { substitutePokedollar: 0, milestones: {}, trials: {} })
  const slots = [...Object.values(rewards.milestones).flatMap(m => m.flatMap(st => (st.alternatives ?? []).flat())), ...Object.values(rewards.trials).flatMap(t => t.byKnockouts.flat(2))]
  for (const sl of slots) for (const sp of sl.pool) if (!species[sp]) issues.push(`rewards: unknown species "${sp}"`)
  for (const tid of Object.keys(rewards.milestones)) if (!trainers.some(t => t.id === tid)) issues.push(`rewards.milestones: unknown trainer "${tid}"`)
  for (const bid of Object.keys(rewards.trials)) if (!bosses.some(b => b.id === bid)) issues.push(`rewards.trials: unknown boss "${bid}"`)
  return { species, moves, movesByType, moveOverrides, resources, buildings, regions, connections, encounters, trainers, leagues, balance, nodeIndex, capitals, rebels, legends, bosses, quests, legendMoves, rewards }
}

function indexUnique<T extends { id: string }>(items: T[], root: string, issues: string[]): Record<string, T> {
  const out: Record<string, T> = {}
  for (const item of items) {
    if (out[item.id]) issues.push(`${root}: duplicate id "${item.id}"`)
    out[item.id] = item
  }
  return out
}

/** playtest-7 C1 (user decision): gifts and fossils at the node where the original games hand them out. */
const GiftEncounters = z.object({
  notice: z.string().optional(),
  /** `originalLevel`: the level the original games hand it out at — a record only; the level follows the faction like any wild pokemon (R10). */
  nodes: z.record(z.string(), z.array(z.object({ species: z.string(), originalLevel: z.string(), source: z.string() }))),
})

/**
 * Each gift takes `percent` % of its node's table (the other entries keep their shares of the
 * rest). A species already in the table keeps its wild entry.
 */
export function withGifts(encounters: Encounters, gifts: z.infer<typeof GiftEncounters>, percent: number): Encounters {
  const out: Encounters = { ...encounters }
  for (const [nodeId, list] of Object.entries(gifts.nodes)) {
    const table = out[nodeId] ?? []
    const added = list.filter(g => !table.some(e => e.species === g.species))
    if (!added.length) continue
    const total = table.reduce((s, e) => s + e.weight, 0)
    const share = percent / 100
    const weight = Math.round((total * share / Math.max(0.01, 1 - share * added.length)) * 100) / 100
    // Table levels are not used for wild levels (faction level + offset); 1–100 says so.
    out[nodeId] = [...table, ...added.map(g => ({ species: g.species, minLevel: 1, maxLevel: 100, weight }))]
  }
  return out
}
