/**
 * AI-8 quests (plan-phase6 A8): the current quest step becomes this month's goal.
 *  - research-lab: upgrade the research lab until the trainer's questResearchLevel (the A7c
 *    diminishing does not apply until then).
 *  - defeat-bosses: when the predicted chance meets the boss threshold (A7b), walk the army to
 *    the boss node and challenge it; while it does not, nothing here (power reinforces instead).
 *  - forced-hideouts: storming is a military candidate tagged with this domain (military.ts).
 *  - elite-four / champion steps: the league domain (league.ts) acts on them.
 */
import { nextLevelCost, buildingLevel } from '../../systems/economy/buildings.ts'
import { adjacentNodes } from '../../systems/league/army.ts'
import { abilityValue } from '../../systems/trainers/abilities.ts'
import { availableBosses, bossSetup, currentStep } from '../../systems/trainers/quests.ts'
import { caution, coolingDown, thresholdFor } from '../memory.ts'
import type { Candidate, Generator } from '../plan.ts'
import { publicSeed } from '../strength.ts'
import { bestPlan, ordersFor, pickTeam } from '../team.ts'
import { factionOf, readyMons, stepToward, tryCommand } from '../util.ts'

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
    const ready = readyMons(s, f)
    const threshold = thresholdFor(s, f.id, 'boss', content)
    for (const { boss, nodeId } of availableBosses(s, f.id, content)) {
      const team = pickTeam(ready, content.balance.battle.grids.league!.maxUnits, boss.team.map(e => (typeof e === 'string' ? e : 'species' in e ? e.species : '')).filter(Boolean), content)
      if (!team.length) continue
      const units = ordersFor(team, 'league', content)
      const plan = bestPlan(t => bossSetup(s, f.id, boss.id, t, units, content), content, publicSeed(s.seed, s.turn, f.id, boss.id), ctx.budget, caution(s, f.id, 'boss', content) > 0)
      if (plan.p < threshold) continue
      const near = f.armyNodeId === nodeId || adjacentNodes(f.armyNodeId, content).includes(nodeId)
      if (near) {
        out.push({ domain: 'quest', key: `quest:boss:${boss.id}`, utility: 0.6 + 0.35 * plan.p, run: st => tryCommand(st, { type: 'challenge-boss', faction: f.id, bossId: boss.id, tactic: plan.tactic, units }, content) })
      } else {
        const to = stepToward(s, content, f.id, f.armyNodeId, nodeId)
        if (to) out.push({ domain: 'quest', key: `quest:army:${to}`, utility: 0.55, run: st => tryCommand(st, { type: 'move-army', faction: f.id, to }, content) })
      }
    }
  }
  return out
}
