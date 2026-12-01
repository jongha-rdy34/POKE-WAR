/**
 * AI-1 monthly planner (plan-phase6 A1, A7, A7a).
 *  1. Each domain (economy, power, league, military, quest) proposes candidates for this month:
 *     a utility (0…1, higher = more urgent), an optional pokedollar cost and a `run` that issues
 *     the same Commands as the player (null = it could not be done).
 *  2. Floor (A7a): every domain with a worthwhile candidate first gets its best one, in order of
 *     weighted score, so no domain starves whatever the trainer leans to.
 *  3. The remaining action slots go to the highest score = utility × trainer weight (A7), with no
 *     domain taking more than maxDomainShare of the month's slots.
 *  Money: each domain may spend at most its share of the month-start pokedollars
 *  (floor + weighted share of the rest); unspent money stays in the treasury.
 *  After a domain acts its candidates are regenerated (the state changed). Ties break on the
 *  candidate key, so the same state always gives the same plan (determinism).
 */
import type { ContentPack } from '../content/load.ts'
import type { FactionId, GameState } from '../core/types.ts'
import type { MockBudget } from './strength.ts'

export const DOMAINS = ['economy', 'power', 'league', 'military', 'quest'] as const
export type Domain = (typeof DOMAINS)[number]

export interface Candidate {
  domain: Domain
  /** Stable identity, also the tie-break (e.g. "build:research-lab", "invade:sq-1:goldenrod-city"). */
  key: string
  utility: number
  /** Pokedollars this action spends (counted against the domain's money share). */
  cost?: number
  run: (state: GameState) => GameState | null
}

export interface AiContext {
  content: ContentPack
  faction: FactionId
  budget: MockBudget
}

export type Generator = (state: GameState, ctx: AiContext) => Candidate[]

export interface TraceEntry { turn: number; faction: FactionId; domain: Domain; key: string; utility: number; phase: 'floor' | 'weighted' }

export interface PlanResult { state: GameState; trace: TraceEntry[] }

const byKey = (a: Candidate, b: Candidate) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

export function trainerWeights(state: GameState, faction: FactionId, content: ContentPack): Record<Domain, number> {
  const trainer = state.factions.find(f => f.id === faction)!.trainerId
  const w: Partial<Record<Domain, number>> = content.balance.ai.trainerWeights[trainer] ?? {}
  return Object.fromEntries(DOMAINS.map(d => [d, w[d] ?? 1])) as Record<Domain, number>
}

/** Money share per domain (A7a): floor each, the rest split by weight. */
export function moneyShares(weights: Record<Domain, number>, floor: number): Record<Domain, number> {
  const total = DOMAINS.reduce((a, d) => a + weights[d], 0)
  const rest = Math.max(0, 1 - floor * DOMAINS.length)
  return Object.fromEntries(DOMAINS.map(d => [d, floor + rest * (weights[d] / total)])) as Record<Domain, number>
}

export function planMonth(state: GameState, ctx: AiContext, generators: Record<Domain, Generator>): PlanResult {
  const A = ctx.content.balance.ai
  const weights = trainerWeights(state, ctx.faction, ctx.content)
  const shares = moneyShares(weights, A.domainFloor)
  const money0 = state.factions.find(f => f.id === ctx.faction)!.resources.pokedollar ?? 0
  const spent: Record<Domain, number> = { economy: 0, power: 0, league: 0, military: 0, quest: 0 }
  const taken: Record<Domain, number> = { economy: 0, power: 0, league: 0, military: 0, quest: 0 }
  const cap = Math.max(1, Math.floor(A.maxDomainShare * A.actionsPerMonth))
  const done = new Set<string>()
  const trace: TraceEntry[] = []
  let s = state

  const affordable = (c: Candidate) => !c.cost || spent[c.domain] + c.cost <= money0 * shares[c.domain]
  const options = (d: Domain): Candidate[] => generators[d](s, ctx)
    .filter(c => c.utility >= A.minUtility && !done.has(c.key) && affordable(c))
    .sort((a, b) => b.utility - a.utility || byKey(a, b))
  const queues = Object.fromEntries(DOMAINS.map(d => [d, options(d)])) as Record<Domain, Candidate[]>

  /** Runs the best runnable candidate of domain `d`; false when none ran. */
  const act = (d: Domain, phase: TraceEntry['phase']): boolean => {
    while (queues[d].length) {
      const c = queues[d].shift()!
      done.add(c.key)
      if (!affordable(c)) continue
      const next = c.run(s)
      if (!next) continue
      s = next
      spent[d] += c.cost ?? 0
      taken[d]++
      trace.push({ turn: state.turn, faction: ctx.faction, domain: d, key: c.key, utility: c.utility, phase })
      for (const x of DOMAINS) queues[x] = options(x)
      return true
    }
    return false
  }

  let slots = A.actionsPerMonth
  // Floor: each domain's best candidate first, strongest weighted score first.
  const floorOrder = DOMAINS.filter(d => queues[d].length)
    .sort((a, b) => queues[b][0]!.utility * weights[b] - queues[a][0]!.utility * weights[a] || (a < b ? -1 : 1))
  for (const d of floorOrder) if (slots > 0 && act(d, 'floor')) slots--
  // Weighted: best score among domains below their cap.
  while (slots > 0) {
    const open = DOMAINS.filter(d => taken[d] < cap && queues[d].length)
    if (!open.length) break
    open.sort((a, b) => queues[b][0]!.utility * weights[b] - queues[a][0]!.utility * weights[a] || (a < b ? -1 : 1))
    let acted = false
    for (const d of open) if ((acted = act(d, 'weighted'))) break
    if (!acted) break
    slots--
  }
  return { state: s, trace }
}
