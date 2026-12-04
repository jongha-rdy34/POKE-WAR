/**
 * AI-1 monthly planner (plan-phase6 A1, A7, A7a).
 *  1. Each domain (economy, power, league, military, quest) proposes candidates for this month:
 *     a utility (0…1, higher = more urgent), an optional pokedollar cost and a `run` that issues
 *     the same Commands as the player (null = it could not be done).
 *  2. Floor (A7a): every domain with a worthwhile candidate first gets its best one, in order of
 *     weighted score, so no domain starves whatever the trainer leans to.
 *  3. The remaining action slots go to the highest score = utility × trainer weight (A7), with no
 *     domain taking more than maxDomainShare of the month's slots.
 *  Unit (CR2): a candidate is one decision and uses one action slot, whatever number of Commands
 *  it issues (a capture session tries several encounters). The trace records both; the A7d limits
 *  apply to decisions and the command distribution is reported beside them.
 *  Money: among the domains that want money this month, each may spend at most its share of the
 *  month-start pokedollars (floor + weighted share of the rest); unspent money stays in the treasury.
 *  After a domain acts its own candidates are regenerated (the others re-validate through their
 *  commands when run, which keeps a month's planning cheap). Ties break on the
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
  /** Defence while the capital is threatened or lost (SPEC-delta-playtest3 D2): ignores the domain cap. */
  urgent?: boolean
}

export interface AiContext {
  content: ContentPack
  faction: FactionId
  budget: MockBudget
}

export type Generator = (state: GameState, ctx: AiContext) => Candidate[]

/**
 * One planned decision. The planner's unit is the decision (one action slot); `commands` is how
 * many Commands it actually issued (a capture session may issue several), reported separately (CR2).
 */
export interface TraceEntry { turn: number; faction: FactionId; domain: Domain; key: string; utility: number; phase: 'floor' | 'weighted'; commands: number }

export interface PlanResult { state: GameState; trace: TraceEntry[] }

const byKey = (a: Candidate, b: Candidate) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

export function trainerWeights(state: GameState, faction: FactionId, content: ContentPack): Record<Domain, number> {
  const trainer = state.factions.find(f => f.id === faction)!.trainerId
  const w: Partial<Record<Domain, number>> = content.balance.ai.trainerWeights[trainer] ?? {}
  return Object.fromEntries(DOMAINS.map(d => [d, w[d] ?? 1])) as Record<Domain, number>
}

/** Money share per domain (A7a): among the domains wanting money, a floor each and the rest by weight. */
export function moneyShares(weights: Record<Domain, number>, floor: number, among: readonly Domain[] = DOMAINS): Record<Domain, number> {
  const total = among.reduce((a, d) => a + weights[d], 0)
  const rest = Math.max(0, 1 - floor * among.length)
  return Object.fromEntries(DOMAINS.map(d => [d, among.includes(d) && total > 0 ? floor + rest * (weights[d] / total) : 0])) as Record<Domain, number>
}

export function planMonth(state: GameState, ctx: AiContext, generators: Record<Domain, Generator>): PlanResult {
  const A = ctx.content.balance.ai
  const weights = trainerWeights(state, ctx.faction, ctx.content)
  const queues0 = Object.fromEntries(DOMAINS.map(d => [d, generators[d](state, ctx)])) as Record<Domain, Candidate[]>
  // Money is split among the domains that want some this month (an idle share would only freeze it).
  const wanting = DOMAINS.filter(d => queues0[d].some(c => (c.cost ?? 0) > 0 && c.utility >= A.minUtility))
  const shares = moneyShares(Object.fromEntries(DOMAINS.map(d => [d, wanting.includes(d) ? weights[d] : 0])) as Record<Domain, number>, A.domainFloor, wanting)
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
  const queues = Object.fromEntries(DOMAINS.map(d => [d, queues0[d].filter(c => c.utility >= A.minUtility && affordable(c)).sort((a, b) => b.utility - a.utility || byKey(a, b))])) as Record<Domain, Candidate[]>

  /**
   * Runs the best runnable candidate of domain `d`; false when none ran. Over the domain cap only
   * urgent candidates may run (Codex #6-3: a refused urgent one must not let ordinary ones through).
   */
  const act = (d: Domain, phase: TraceEntry['phase']): boolean => {
    const overCap = taken[d] >= cap
    while (queues[d].length) {
      if (overCap && !queues[d][0]!.urgent) {
        // Skip ordinary candidates until an urgent one (they stay out this month).
        const i = queues[d].findIndex(x => x.urgent)
        if (i < 0) return false
        queues[d].splice(0, i)
      }
      const c = queues[d].shift()!
      done.add(c.key)
      if (!affordable(c)) continue
      const next = c.run(s)
      if (!next) continue
      let commands = 0
      for (let i = s.log.length; i < next.log.length; i++) {
        const e = next.log[i]!
        if (e.type === 'command-accepted' && e.command.faction === ctx.faction) commands++
      }
      s = next
      spent[d] += c.cost ?? 0
      taken[d]++
      trace.push({ turn: state.turn, faction: ctx.faction, domain: d, key: c.key, utility: c.utility, phase, commands })
      // Only the acting domain sees its own effects; the others' candidates re-validate when run.
      queues[d] = options(d)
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
    const open = DOMAINS.filter(d => queues[d].length && (taken[d] < cap || queues[d].some(c => c.urgent)))
    if (!open.length) break
    open.sort((a, b) => queues[b][0]!.utility * weights[b] - queues[a][0]!.utility * weights[a] || (a < b ? -1 : 1))
    let acted = false
    for (const d of open) if ((acted = act(d, 'weighted'))) break
    if (!acted) break
    slots--
  }
  return { state: s, trace }
}
