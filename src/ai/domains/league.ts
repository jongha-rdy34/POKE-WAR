/**
 * AI-6 league: gym order and elite four timing.
 *  - Gyms: among open gyms, the best predicted win chance (team picked for that gym, best tactic).
 *    Challenge when the army is there and the chance meets the class threshold (A3, A7b), never
 *    while gyms are cooling down; otherwise walk the army one step toward the most winnable gym.
 *    Stalled (no battle for stallMonths, gyms not cautious): the threshold drops by stallRelief —
 *    a lost battle still pays experience, and the A7b streak rule caps the losses.
 *  - Elite four: chance of beating the four members in one run (chained, HP wears down; clearing
 *    them unlocks invasions abroad), then of the whole run with the champion once cleared, refined
 *    by one real mock run (leagueChance). Challenge when it meets the league threshold, or — when a
 *    quest only needs elite four progress — when the first battle alone does, or as a training
 *    run (balance.ai.leagueTraining: first win likely and enough expected wins; never while the
 *    league is cautious after a losing streak, A7b).
 */
import type { ContentPack } from '../../content/load.ts'
import { createRng } from '../../core/rng.ts'
import type { DeployOrder, GameState } from '../../core/types.ts'
import { challengeLeagueWithLogs, gymSetup, leagueSetups } from '../../systems/league/challenge.ts'
import { gymTeam } from '../../systems/league/teams.ts'
import { currentStep } from '../../systems/trainers/quests.ts'
import { caution, coolingDown, idleMonths, thresholdFor } from '../memory.ts'
import type { Candidate, Generator } from '../plan.ts'
import { estimateBattle, publicSeed, type MockBudget } from '../strength.ts'
import { bestPlan, ordersFor, pickTeam } from '../team.ts'
import { factionOf, readyMons, stepToward, tryCommand } from '../util.ts'
import { adjacentNodes } from '../../systems/league/army.ts'

export const league: Generator = (s, ctx) => {
  const content = ctx.content
  const f = factionOf(s, ctx.faction)
  const L = content.leagues[f.id]
  if (!L || f.league.champion) return []
  const ready = readyMons(s, f)
  const n = content.balance.battle.grids.league!.maxUnits
  if (ready.length === 0) return []
  const out: Candidate[] = []
  const open = L.gyms.filter(g => !f.league.gymsBeaten.includes(g.id) && f.badges >= g.unlockBadges)
  const near = (node: string) => f.armyNodeId === node || adjacentNodes(f.armyNodeId, content).includes(node)

  if (open.length) {
    const gymCool = coolingDown(s, f.id, 'gym', content)
    // Stalled (no battle for stallMonths) and not cautious: a lost gym battle still pays experience.
    const stalled = caution(s, f.id, 'gym', content) === 0 && idleMonths(s, f.id) >= content.balance.ai.stallMonths
    const threshold = thresholdFor(s, f.id, 'gym', content) - (stalled ? content.balance.ai.stallRelief : 0)
    const plans = open.map(g => {
      const team = pickTeam(ready, n, gymTeam(g, f.badges, f.trainerId, content.balance).members.map(m => m.species), content)
      const units = ordersFor(team, 'league', content)
      const auto = gymSetup(s, f.id, g.id, 'aggressive', units, content) === null
      const plan = auto ? { tactic: 'aggressive' as const, p: 1 } : bestPlan(t => gymSetup(s, f.id, g.id, t, units, content)!, content, publicSeed(s.seed, s.turn, f.id, g.id), ctx.budget, caution(s, f.id, 'gym', content) > 0)
      return { gym: g, units, ...plan }
    }).sort((a, b) => b.p - a.p || (a.gym.id < b.gym.id ? -1 : 1))
    for (const pl of plans) {
      if (!near(pl.gym.nodeId) || gymCool || pl.p < threshold) continue
      out.push({
        domain: 'league', key: `gym:${pl.gym.id}`, utility: 0.5 + 0.4 * pl.p,
        run: st => tryCommand(st, { type: 'challenge-gym', faction: f.id, gymId: pl.gym.id, tactic: pl.tactic, units: pl.units }, content),
      })
    }
    const goal = plans.find(pl => !near(pl.gym.nodeId) && stepToward(s, content, f.id, f.armyNodeId, pl.gym.nodeId))
    if (goal && !out.length) {
      const to = stepToward(s, content, f.id, f.armyNodeId, goal.gym.nodeId)!
      out.push({ domain: 'league', key: `army:${to}`, utility: 0.35 + 0.3 * goal.p, run: st => tryCommand(st, { type: 'move-army', faction: f.id, to }, content) })
    }
    return out
  }

  // All badges: elite four (then the champion).
  if (coolingDown(s, f.id, 'league', content)) return out
  const team = pickTeam(ready, n, [], content)
  const units = ordersFor(team, 'league', content)
  const cautious = caution(s, f.id, 'league', content) > 0
  const p = leagueChance(s, f.id, units, content, ctx.budget, cautious)
  const step = currentStep(f, content)
  // A quest that only needs elite four progress: the first member alone is worth a try.
  const first = step?.type === 'elite-four-any' && f.league.eliteFourBest === 0 ? chain(s, f.id, units, content, 1) : 0
  const threshold = thresholdFor(s, f.id, 'league', content)
  // Training run (not while cautious): the first member is likely beaten and two or more wins are
  // expected — the league battles are the best experience there is, and they count as progress.
  const T = content.balance.ai.leagueTraining
  const training = !cautious && chain(s, f.id, units, content, 1) >= T.firstWin && expectedWins(s, f.id, units, content) >= T.expectedWins
  if (p >= threshold || first >= threshold || training) {
    out.push({
      domain: 'league', key: 'elite-four', utility: 0.6 + 0.3 * Math.max(p, first, training ? T.firstWin : 0),
      run: st => tryCommand(st, { type: 'challenge-league', faction: f.id, tactic: LEAGUE_TACTIC, units }, content),
    })
  }
  return out
}

const LEAGUE_TACTIC = 'type-advantage' as const

/**
 * Closed-form chance of winning the first `battles` league battles in a row. HP carries over:
 * after a won battle with kill-speed ratio r the team keeps about √(1 − 1/r) of its HP (square law).
 */
export function chain(s: GameState, faction: string, units: DeployOrder[], content: ContentPack, battles: number): number {
  let scale = 1
  let p = 1
  for (const setup of leagueSetups(s, faction, LEAGUE_TACTIC, units, content).slice(0, battles)) {
    const worn = { ...setup, attacker: { ...setup.attacker, units: setup.attacker.units.map(u => ({ ...u, hp: Math.max(1, Math.round(u.hp * scale)) })) } }
    const e = estimateBattle(worn, content)
    p *= e.p
    scale *= Math.sqrt(Math.max(0.05, 1 - 1 / Math.max(1, e.ratio)))
  }
  return p
}

/** Expected battles won in a row in a league run (sum over k of the chance to win the first k). */
export function expectedWins(s: GameState, faction: string, units: DeployOrder[], content: ContentPack): number {
  let sum = 0
  for (let k = 1; k <= 5; k++) sum += chain(s, faction, units, content, k)
  return sum
}

/**
 * The league goal's chance: the elite four (4 battles) until cleared, then the champion run (5).
 * Inside the mock band one real run of the whole challenge on a copy with a public seed refines
 * it (A3; nothing of the copy is kept). `cautious`: the run can only lower it (A7b).
 */
export function leagueChance(s: GameState, faction: string, units: DeployOrder[], content: ContentPack, budget?: MockBudget, cautious = false): number {
  const f = factionOf(s, faction)
  const goal = f.league.eliteFourCleared ? 5 : 4
  const est = chain(s, faction, units, content, goal)
  const [lo, hi] = content.balance.ai.mockBand
  if (!budget || budget.left <= 0 || est < lo || est > hi) return est
  budget.left--
  const copy = { ...s, rng: createRng(publicSeed(s.seed, s.turn, faction, 'league')) }
  const after = factionOf(challengeLeagueWithLogs(copy, { type: 'challenge-league', faction, tactic: LEAGUE_TACTIC, units }, content).state, faction)
  const won = goal === 4 ? after.league.eliteFourCleared : after.league.champion
  const p = (est + (won ? 1 : 0)) / 2
  return cautious ? Math.min(est, p) : p
}
