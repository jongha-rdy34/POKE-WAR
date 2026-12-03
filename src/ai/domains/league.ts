/**
 * AI-6 league: gym order and elite four timing.
 *  - Squads (SPEC-delta-playtest1 R4): the first squad is the league squad, kept full of the best
 *    ready pokemon; any squad standing on an open gym challenges it with its best six (team picked
 *    for that gym, best tactic) when the chance meets the class threshold (A3, A7b), never while
 *    gyms are cooling down; the league squad walks toward the most winnable reachable gym.
 *    Stalled (no battle for stallMonths, gyms not cautious): the threshold drops by stallRelief —
 *    a lost battle still pays experience, and the A7b streak rule caps the losses.
 *  - Elite four (playtest-2 L): every squad not yet in a battle this month may take one member
 *    still standing (any order; each member once a month), then the champion once all four fell —
 *    single battles like gyms: the squad's best six for that team, best tactic, predicted chance at
 *    least the league threshold (lowered when stalled, never while cautious, A7b). Best squad and
 *    opponent pairs first, each used once.
 */
import type { LeagueOpponent } from '../../core/types.ts'
import { eliteFourLeft, gymSetup, leagueKey, leagueSetup, leagueSpecies } from '../../systems/league/challenge.ts'
import { gymTeam } from '../../systems/league/teams.ts'
import { currentStep } from '../../systems/trainers/quests.ts'
import { caution, coolingDown, idleMonths, thresholdFor } from '../memory.ts'
import type { Candidate, Generator } from '../plan.ts'
import { publicSeed } from '../strength.ts'
import { bestPlan, ordersFor, pickTeam } from '../team.ts'
import { factionOf, leagueSquadRefresh, ownerOf, pathStep, readyMons, squadReadyMons, tryCommand } from '../util.ts'

export const league: Generator = (s, ctx) => {
  const content = ctx.content
  const f = factionOf(s, ctx.faction)
  const L = content.leagues[f.id]
  if (!L || f.league.champion) return []
  const ready = readyMons(s, f)
  const n = content.balance.battle.grids.league!.maxUnits
  if (ready.length === 0) return []
  const out: Candidate[] = []
  const open = L.gyms.filter(g => !f.league.gymsBeaten.includes(g.id) && f.badges >= g.unlockBadges && ownerOf(s, g.nodeId) === f.id)
  const refresh = leagueSquadRefresh(s, content, f.id)
  if (refresh) out.push({ domain: 'league', key: `league-squad:${s.turn}`, utility: f.squads.length ? 0.45 : 0.8, run: st => leagueSquadRefresh(st, content, f.id) })

  if (open.length) {
    const gymCool = coolingDown(s, f.id, 'gym', content)
    // Stalled (no battle for stallMonths) and not cautious: a lost gym battle still pays experience.
    const stalled = caution(s, f.id, 'gym', content) === 0 && idleMonths(s, f.id) >= content.balance.ai.stallMonths
    const threshold = thresholdFor(s, f.id, 'gym', content) - (stalled ? content.balance.ai.stallRelief : 0)
    const cautious = caution(s, f.id, 'gym', content) > 0
    /** A squad's plan for a gym: its best six for that gym, best tactic, predicted chance. */
    const planFor = (squadId: string, g: (typeof open)[number]) => {
      const team = pickTeam(squadReadyMons(s, f, squadId), n, gymTeam(g, f.badges, f.trainerId, content.balance).members.map(m => m.species), content)
      const units = ordersFor(team, 'league', content)
      if (!units.length) return { gym: g, units, tactic: 'aggressive' as const, p: 0 }
      const auto = gymSetup(s, f.id, g.id, 'aggressive', units, content) === null
      const plan = auto ? { tactic: 'aggressive' as const, p: 1 } : bestPlan(t => gymSetup(s, f.id, g.id, t, units, content)!, content, publicSeed(s.seed, s.turn, f.id, squadId, g.id), ctx.budget, cautious)
      return { gym: g, units, ...plan }
    }
    // R4: every squad standing on an open gym may challenge it (each squad and gym once a month).
    for (const sq of f.squads) {
      if (sq.voyage || sq.challengedTurn === s.turn || gymCool) continue
      const g = open.find(x => x.nodeId === sq.nodeId)
      if (!g) continue
      const pl = planFor(sq.id, g)
      if (pl.p < threshold) continue
      out.push({
        domain: 'league', key: `gym:${g.id}:${sq.id}`, utility: 0.5 + 0.4 * pl.p,
        run: st => tryCommand(st, { type: 'challenge-gym', faction: f.id, gymId: g.id, squadId: sq.id, tactic: pl.tactic, units: pl.units }, content),
      })
    }
    // The league squad walks to the most winnable open gym it can reach.
    const lead = f.squads[0]
    if (lead && !lead.voyage && lead.movedTurn !== s.turn) {
      const goal = open.filter(g => g.nodeId !== lead.nodeId)
        .map(g => ({ g, p: planFor(lead.id, g).p, to: pathStep(s, content, f.id, lead.nodeId, g.nodeId) }))
        .filter(x => x.to)
        .sort((a, b) => b.p - a.p || (a.g.id < b.g.id ? -1 : 1))[0]
      if (goal && !out.some(c => c.key.endsWith(`:${lead.id}`))) {
        out.push({ domain: 'league', key: `league-move:${lead.id}:${goal.to}`, utility: 0.35 + 0.3 * goal.p, run: st => tryCommand(st, { type: 'move-squad', faction: f.id, squadId: lead.id, to: goal.to! }, content) })
      }
    }
    return out
  }

  // All badges: the elite four members one by one, in any order, then the champion (playtest-2 L).
  if (coolingDown(s, f.id, 'league', content)) return out
  const cautious = caution(s, f.id, 'league', content) > 0
  const stalled = !cautious && idleMonths(s, f.id) >= content.balance.ai.stallMonths
  const threshold = thresholdFor(s, f.id, 'league', content) - (stalled ? content.balance.ai.stallRelief : 0)
  // A quest that needs elite four progress makes the first member worth a little more.
  const questBoost = currentStep(f, content)?.type === 'elite-four-any' && f.league.eliteFourBeaten.length === 0 ? 0.1 : 0
  const targets: LeagueOpponent[] = (f.league.eliteFourCleared ? ['champion' as const] : eliteFourLeft(f, content))
    .filter(o => f.league.tries[leagueKey(o)] !== s.turn)
  const plans = f.squads.filter(sq => !sq.voyage && sq.challengedTurn !== s.turn).flatMap(sq => {
    const mons = squadReadyMons(s, f, sq.id)
    if (!mons.length) return []
    return targets.map(o => {
      const units = ordersFor(pickTeam(mons, n, leagueSpecies(f, o, content), content), 'league', content)
      const plan = bestPlan(t => leagueSetup(s, f.id, o, t, units, content), content, publicSeed(s.seed, s.turn, f.id, sq.id, leagueKey(o)), ctx.budget, cautious)
      return { sq, o, units, ...plan }
    })
  }).filter(x => x.units.length && x.p >= threshold)
    .sort((a, b) => b.p - a.p || (a.sq.id < b.sq.id ? -1 : a.sq.id > b.sq.id ? 1 : 0))
  // Each squad and each opponent once a month: best pairs first.
  const usedSquads = new Set<string>()
  const usedTargets = new Set<string>()
  for (const x of plans) {
    const key = leagueKey(x.o)
    if (usedSquads.has(x.sq.id) || usedTargets.has(key)) continue
    usedSquads.add(x.sq.id)
    usedTargets.add(key)
    out.push({
      domain: 'league', key: `${key}:${x.sq.id}`, utility: 0.6 + 0.3 * x.p + questBoost,
      run: st => tryCommand(st, { type: 'challenge-league', faction: f.id, opponent: x.o, squadId: x.sq.id, tactic: x.tactic, units: x.units }, content),
    })
  }
  return out
}
