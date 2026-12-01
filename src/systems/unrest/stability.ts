/**
 * unrest ①: stability per faction × region (plan-phase5 U1, U2; SPEC 안정도).
 * Home region starts at balance.economy.stability.start (70), an occupied region at
 * balance.unrest.occupiedStart (50) when the faction first takes a node there.
 * Month end (stability-tension phase), for every region a faction holds:
 *   − occupied decay (per occupied node, averaged; Maxie: non-port 3, Archie: port 0; a stationed squad: 2)
 *   − berry shortage this month, − non-champion invasion this month (home region)
 *   + league win this month (home region), + peaceful month (Silver −30%)
 * Below 50 production −25% (economy), below 30 rebels rise, below 10 a node defects (./rebels.ts).
 */
import type { ContentPack } from '../../content/load.ts'
import type { Faction, FactionId, GameState, RegionId } from '../../core/types.ts'

export const clampStability = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10))

/** Stability the faction has in a region (home default when missing). */
export function stabilityOf(f: Faction, region: RegionId, content: ContentPack): number {
  return f.stability[region] ?? (region === f.id ? content.balance.economy.stability.start : content.balance.unrest.occupiedStart)
}

/** Ensures a stability entry for every region the faction holds a node in; drops lost occupied regions. */
export function syncStabilityRegions(state: GameState, content: ContentPack): GameState {
  return {
    ...state,
    factions: state.factions.map(f => {
      const held = new Set(state.nodes.filter(n => n.owner === f.id).map(n => n.regionId))
      held.add(f.id)
      const next: Record<RegionId, number> = {}
      for (const r of [...held].sort()) next[r] = stabilityOf(f, r, content)
      const same = Object.keys(next).length === Object.keys(f.stability).length && Object.entries(next).every(([k, v]) => f.stability[k] === v)
      return same ? f : { ...f, stability: next }
    }),
  }
}

/** Decay of one occupied node for this faction (trainer abilities from balance.trainers). */
function nodeDecay(f: Faction, port: boolean, garrisoned: boolean, content: ContentPack): number {
  const t = content.balance.trainers[f.trainerId] ?? {}
  const M = content.balance.unrest.monthly
  let decay = M.occupiedDecay
  if (port && t.portOccupiedDecay !== undefined) decay = t.portOccupiedDecay
  if (!port && t.occupiedStabilityDecay !== undefined) decay = t.occupiedStabilityDecay
  // A squad stationed there eases it (user decision); the better of the two values applies.
  return garrisoned ? Math.min(decay, M.garrisonedDecay) : decay
}

/** This month's stability delta per region for a faction. */
export function monthlyDelta(state: GameState, f: Faction, content: ContentPack): Record<RegionId, number> {
  const M = content.balance.unrest.monthly
  const now = state.log.filter(e => e.turn === state.turn)
  const mine = (e: (typeof now)[number]) => 'faction' in e && e.faction === f.id
  const shortage = now.some(e => e.type === 'berry-shortage' && mine(e))
  const nonChampionInvasions = now.filter(e => e.type === 'invasion' && mine(e) && !e.champion).length
  const leagueWins = now.filter(e => (e.type === 'gym-cleared' || e.type === 'became-champion') && mine(e)).length
  const troubled = now.some(e => (e.type === 'invasion' && (e.faction === f.id || e.defender === f.id))
    || (e.type === 'node-captured' && e.from === f.id) || (e.type === 'rebellion-started' && e.faction === f.id))
  const peacefulCut = content.balance.trainers[f.trainerId]?.peacefulStabilityPenalty ?? 0
  const out: Record<RegionId, number> = {}
  for (const region of Object.keys(f.stability)) {
    let d = 0
    if (region !== f.id) {
      const nodes = state.nodes.filter(n => n.owner === f.id && n.regionId === region)
      const guarded = new Set(f.squads.filter(q => !q.voyage).map(q => q.nodeId))
      if (nodes.length) d -= nodes.reduce((a, n) => a + nodeDecay(f, !!content.nodeIndex[n.id]?.node.port, guarded.has(n.id), content), 0) / nodes.length
    } else {
      d -= nonChampionInvasions * M.nonChampionInvasion
      d += leagueWins * M.leagueWin
    }
    if (shortage) d -= M.berryShortage
    if (!troubled) d += M.peaceful * (1 - peacefulCut)
    out[region] = d
  }
  return out
}

/** Month-end stability update (before rebels are checked). */
export function updateStability(state: GameState, content: ContentPack): GameState {
  let s = syncStabilityRegions(state, content)
  const log = [...s.log]
  const factions = s.factions.map(f => {
    if (f.defeated) return f
    const delta = monthlyDelta(s, f, content)
    const stability = { ...f.stability }
    for (const [region, d] of Object.entries(delta)) {
      const from = stability[region]!
      const to = clampStability(from + d)
      if (to !== from) log.push({ turn: s.turn, type: 'stability-changed', faction: f.id, region, from, to })
      stability[region] = to
    }
    return { ...f, stability }
  })
  s = { ...s, factions, log }
  return s
}

/** Average stability over the regions a faction holds (score term, U9). */
export function averageStability(f: Faction): number {
  const v = Object.values(f.stability)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0
}

export function addStability(state: GameState, faction: FactionId, region: RegionId, amount: number, content: ContentPack): GameState {
  return {
    ...state,
    factions: state.factions.map(f => (f.id === faction ? { ...f, stability: { ...f.stability, [region]: clampStability(stabilityOf(f, region, content) + amount) } } : f)),
  }
}
