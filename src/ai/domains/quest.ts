/**
 * AI-8 quests (plan-phase6 A8): the current quest step becomes this month's goal.
 *  - research-lab: upgrade the research lab until the trainer's questResearchLevel (the A7c
 *    diminishing does not apply until then).
 *  - defeat-bosses: when the predicted chance meets the boss threshold (A7b), a squad on the boss
 *    node challenges it and the league squad walks there (R4); while it does not, nothing here (power reinforces instead).
 *  - forced-hideouts: storming is a military candidate tagged with this domain (military.ts).
 *  - elite-four / champion steps: the league domain (league.ts) acts on them.
 */
import { nextLevelCost, buildingLevel } from '../../systems/economy/buildings.ts'
import { abilityValue } from '../../systems/trainers/abilities.ts'
import { availableBosses, bossApproach, bossSetup, currentStep } from '../../systems/trainers/quests.ts'
import { caution, coolingDown, thresholdFor } from '../memory.ts'
import type { Candidate, Generator } from '../plan.ts'
import { publicSeed } from '../strength.ts'
import { bestPlan, ordersFor, pickTeam } from '../team.ts'
import { factionOf, pathStep, squadReadyMons, tryCommand } from '../util.ts'

export const quest: Generator = (s, ctx) => {
  const content = ctx.content
  const f = factionOf(s, ctx.faction)
  const step = currentStep(f, content)
  if (!step) return []
  const out: Candidate[] = []
  if (step.type === 'research-lab') {
    const need = abilityValue(f, 'questResearchLevel', content, 1)
    const cost = nextLevelCost(f, 'research-lab', content)
    if (cost && buildingLevel(f, 'research-lab') < need) {
      out.push({ domain: 'quest', key: 'quest:research-lab', utility: 0.85, cost: cost.pokedollar ?? 0, run: st => tryCommand(st, { type: 'upgrade-building', faction: f.id, building: 'research-lab' }, content) })
    }
  }
  if (step.type === 'defeat-bosses' && !coolingDown(s, f.id, 'boss', content)) {
    const threshold = thresholdFor(s, f.id, 'boss', content)
    const cautious = caution(s, f.id, 'boss', content) > 0
    const bossSpecies = (b: { team: readonly unknown[] }) => b.team.map(e => (typeof e === 'string' ? e : (e as { species?: string }).species ?? '')).filter(Boolean)
    for (const { boss, nodeId } of availableBosses(s, f.id, content)) {
      // R4: a squad standing on the boss node challenges it; the league squad walks there.
      const plan = (squadId: string) => {
        const team = pickTeam(squadReadyMons(s, f, squadId), content.balance.battle.grids.league!.maxUnits, bossSpecies(boss), content)
        const units = ordersFor(team, 'league', content)
        return units.length ? { units, ...bestPlan(t => bossSetup(s, f.id, boss.id, t, units, content), content, publicSeed(s.seed, s.turn, f.id, squadId, boss.id), ctx.budget, cautious) } : null
      }
      // Phase 15: the Creator's Trial is challenged from its node or a node next to it; it is one battle
      // whose rewards follow the knockouts, so the AI goes in when ready rather than waiting to win.
      const from = bossApproach(boss, nodeId, content)
      const need = boss.oneShot ? content.balance.ai.oneShotBossChance : threshold
      for (const sq of f.squads.filter(q => !q.voyage && from.includes(q.nodeId) && q.challengedTurn !== s.turn)) {
        const pl = plan(sq.id)
        if (pl && pl.p >= need) out.push({ domain: 'quest', key: `quest:boss:${boss.id}:${sq.id}`, utility: 0.6 + 0.35 * pl.p, run: st => tryCommand(st, { type: 'challenge-boss', faction: f.id, bossId: boss.id, squadId: sq.id, tactic: pl.tactic, units: pl.units }, content) })
      }
      const lead = f.squads[0]
      if (!lead || lead.voyage || lead.movedTurn === s.turn || from.includes(lead.nodeId)) continue
      const pl = plan(lead.id)
      // Walk to the boss node, or (adjacent approach) to the first own node next to it that a path reaches.
      const goals = boss.approach === 'adjacent' ? from.filter(n => s.nodes.find(x => x.id === n)?.owner === f.id) : [nodeId]
      const to = pl && pl.p >= need ? goals.map(g => pathStep(s, content, f.id, lead.nodeId, g)).find(x => !!x) ?? null : null
      if (to) out.push({ domain: 'quest', key: `quest:move:${lead.id}:${to}`, utility: 0.55, run: st => tryCommand(st, { type: 'move-squad', faction: f.id, squadId: lead.id, to }, content) })
    }
  }
  return out
}
