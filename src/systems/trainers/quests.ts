/**
 * trainers R-2..R-4: quests, special bosses and legend rewards, all driven by content
 * (content/quests.json, content/special-bosses.json, content/legends.json) and balance.
 *  - Each faction follows its trainer's quest; steps complete in order at month end (and right
 *    after a boss win). A step already satisfied completes at once.
 *  - forced-hideouts (T3): at balance.trainers.<t>.rocketHideoutEventTurn the group occupies the
 *    listed nodes the faction holds (they keep their owner, produce nothing); done when all are retaken.
 *  - defeat-bosses (T1/T2): the bosses appear (fixed node, or a seeded non-capital node of the
 *    faction's region) and can be challenged like a gym (army at or next to the node, once a
 *    month, 6:6 league battle). A boss may drop a quest item (orbs).
 *  - offer-item: the item is used up ("offered at the altar") as soon as it is held.
 *  - Reward: the legend joins (registry T6); if it is already claimed, rare candies instead.
 *    legendTensionGain raises world tension (Groudon / Kyogre).
 */
import { createRng } from '../../core/rng.ts'
import type { ContentPack } from '../../content/load.ts'
import type { Quest, QuestStep, SpecialBoss } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, Faction, FactionId, GameState, NodeId, QuestProgress, Rebellion } from '../../core/types.ts'
import { applyBattleResult } from '../battle/apply.ts'
import { npcUnits, ownUnits, validateDeploy } from '../battle/deploy.ts'
import { simulateBattle } from '../battle/simulate.ts'
import type { BattleLog, BattleSetup } from '../battle/types.ts'
import { topLevel } from '../conquest/invade.ts'
import { addResources } from '../economy/income.ts'
import { buildingLevel } from '../economy/buildings.ts'
import { markChallenge, squadChallengeProblem, shareBenchExp } from '../conquest/squads.ts'
import { resolveTeam, spreadLevels } from '../league/teams.ts'
import { addPokemon } from '../roster/pokemon.ts'
import { abilityValue, factionModifiers } from './abilities.ts'

type ChallengeBoss = Extract<Command, { type: 'challenge-boss' }>

const factionOf = (s: GameState, id: FactionId) => s.factions.find(f => f.id === id)!
const patch = (s: GameState, id: FactionId, fn: (f: Faction) => Faction): GameState => ({ ...s, factions: s.factions.map(f => (f.id === id ? fn(f) : f)) })
const isLegend = (sp: string, content: ContentPack) => !!(content.species[sp]?.isLegendary || content.species[sp]?.isMythical)

export const questOf = (f: Faction, content: ContentPack): Quest | undefined => (f.quest ? content.quests.find(q => q.id === f.quest!.id) : undefined)

/** Initial progress for a trainer, or null when the trainer has no quest. */
export function initialQuest(trainerId: string, content: ContentPack): QuestProgress | null {
  const q = content.quests.find(x => x.trainer === trainerId)
  return q ? { id: q.id, step: 0, done: false, items: [], bossesDefeated: [], hideouts: [] } : null
}

export function currentStep(f: Faction, content: ContentPack): QuestStep | null {
  const q = questOf(f, content)
  return q && f.quest && !f.quest.done ? (q.steps[f.quest.step] ?? null) : null
}

function hash(state: GameState, ...parts: string[]): number {
  let h = state.seed >>> 0
  for (const p of parts) for (let i = 0; i < p.length; i++) h = Math.imul(h ^ p.charCodeAt(i), 16777619) >>> 0
  return h
}

/** Where a boss stands for this faction: its fixed node, or a seeded non-capital node of the faction's region. */
export function bossNode(state: GameState, boss: SpecialBoss, faction: FactionId, content: ContentPack): NodeId {
  if (boss.nodeId) return boss.nodeId
  const region = content.regions.find(r => r.id === faction)!
  const nodes = region.nodes.filter(n => !n.capital).map(n => n.id).sort()
  return nodes[hash(state, 'boss', boss.id, faction) % nodes.length]!
}

/** Bosses this faction can challenge now (current quest step), with their nodes. */
export function availableBosses(state: GameState, faction: FactionId, content: ContentPack): { boss: SpecialBoss; nodeId: NodeId }[] {
  const f = factionOf(state, faction)
  const step = currentStep(f, content)
  if (step?.type !== 'defeat-bosses') return []
  return step.bosses.filter(b => !f.quest!.bossesDefeated.includes(b))
    .map(id => content.bosses.find(b => b.id === id)!)
    .map(boss => ({ boss, nodeId: bossNode(state, boss, faction, content) }))
}

/** Adds a legend to a faction if it is still free in the world (registry). Returns whether it joined. */
export function grantLegend(state: GameState, faction: FactionId, species: string, level: number, via: string, content: ContentPack): { state: GameState; granted: boolean } {
  const taken = state.legends[species] !== undefined || state.factions.some(f => f.pokemon.some(p => p.species === species))
  if (taken) return { state, granted: false }
  const r = addPokemon(state, faction, species, level, content)
  if (!r.added) return { state, granted: false }
  const s: GameState = { ...r.state, legends: { ...r.state.legends, [species]: faction }, log: [...r.state.log, { turn: r.state.turn, type: 'legend-claimed', faction, species, via }] }
  return { state: s, granted: true }
}

/** Red: becoming champion grants a guaranteed capture of one unclaimed legend (T5). */
export function claimChampionLegend(state: GameState, faction: FactionId, content: ContentPack): GameState {
  if (!abilityValue(factionOf(state, faction), 'championLegendCapture', content)) return state
  for (const sp of content.legends.championCapture) {
    const r = grantLegend(state, faction, sp, content.balance.quests.rewardLevel, 'champion-reward', content)
    if (r.granted) return r.state
  }
  return state
}

/** The node a hideout record should occupy now: its target if ours and free, else a free non-capital home node not used by another record. */
function hideoutSite(state: GameState, f: Faction, target: NodeId, taken: Set<NodeId>, content: ContentPack): NodeId | null {
  const free = (n: NodeId) => state.nodes.find(x => x.id === n)?.owner === f.id && !state.rebellions.some(r => r.nodeId === n) && !taken.has(n)
  if (free(target)) return target
  return state.nodes.filter(n => n.regionId === f.id && content.capitals[f.id] !== n.id && free(n.id)).map(n => n.id).sort()[0] ?? null
}

/** Places pending hideouts (target or substitute); records stay pending when no node is available. */
function placeHideouts(state: GameState, f: Faction, step: Extract<QuestStep, { type: 'forced-hideouts' }>, content: ContentPack): GameState {
  const H = content.balance.quests.hideout
  const group = content.rebels.find(g => g.id === step.group)!
  const level = Math.max(1, Math.min(100, Math.round(topLevel(state, f.id) * H.levelRatio)))
  const records = f.quest!.hideouts.length ? f.quest!.hideouts : step.nodes.map(target => ({ target, node: null, state: 'pending' as const }))
  const taken = new Set(records.flatMap(r => (r.state === 'active' && r.node ? [r.node] : [])))
  const forces: Rebellion[] = []
  const next = records.map(r => {
    if (r.state !== 'pending') return r
    const node = hideoutSite(state, f, r.target, taken, content)
    if (!node) return r
    taken.add(node)
    forces.push({
      id: `hideout-${f.id}-${node}-${state.turn}`, kind: 'hideout', group: group.id, nodeId: node, against: f.id, legend: null, since: state.turn,
      units: Array.from({ length: H.size }, (_, i) => ({ species: group.species[(hash(state, node, String(i)) % group.species.length)]!, level })),
    })
    return { ...r, node, state: 'active' as const }
  })
  let s = patch(state, f.id, x => ({ ...x, quest: { ...x.quest!, hideouts: next } }))
  if (forces.length) {
    s = { ...s, rebellions: [...s.rebellions, ...forces], log: [...s.log, { turn: s.turn, type: 'hideouts-appeared', faction: f.id, group: group.id, nodes: forces.map(x => x.nodeId) }] }
  }
  return s
}

/** A hideout force is gone: cleared when its faction stormed it, otherwise it must be placed again. */
export function hideoutRemoved(state: GameState, against: FactionId, node: NodeId, by: FactionId): GameState {
  return patch(state, against, f => (f.quest
    ? { ...f, quest: { ...f.quest, hideouts: f.quest.hideouts.map(h => (h.state === 'active' && h.node === node ? (by === against ? { ...h, state: 'cleared' as const } : { ...h, node: null, state: 'pending' as const }) : h)) } }
    : f))
}

/** Is this step satisfied now? (May change the state: hideouts spawn, items are offered.) */
function evaluate(state: GameState, f: Faction, step: QuestStep, content: ContentPack): { state: GameState; done: boolean } {
  switch (step.type) {
    case 'elite-four-any': return { state, done: f.league.eliteFourBeaten.length >= 1 }
    case 'elite-four-cleared': return { state, done: f.league.eliteFourCleared }
    case 'champion': return { state, done: f.league.champion }
    case 'research-lab': return { state, done: buildingLevel(f, 'research-lab') >= abilityValue(f, 'questResearchLevel', content, 3) }
    case 'defeat-bosses': return { state, done: step.bosses.every(b => f.quest!.bossesDefeated.includes(b)) }
    case 'offer-item': {
      if (!f.quest!.items.includes(step.item)) return { state, done: false }
      return { state: patch(state, f.id, x => ({ ...x, quest: { ...x.quest!, items: x.quest!.items.filter(i => i !== step.item) } })), done: true }
    }
    case 'forced-hideouts': {
      // Done only when every hideout actually appeared and was stormed by this faction (Codex I2).
      const at = abilityValue(f, 'rocketHideoutEventTurn', content, 1) - 1
      if (state.turn < at) return { state, done: false }
      const s = placeHideouts(state, f, step, content)
      const recs = factionOf(s, f.id).quest!.hideouts
      return { state: s, done: recs.length === step.nodes.length && recs.every(h => h.state === 'cleared') }
    }
  }
}

function reward(state: GameState, f: Faction, quest: Quest, content: ContentPack): GameState {
  const r = grantLegend(state, f.id, quest.reward, content.balance.quests.questRewardLevel, `quest:${quest.id}`, content)
  let s = r.state
  if (r.granted) {
    const gain = abilityValue(f, 'legendTensionGain', content)
    if (gain) s = { ...s, tension: { ...s.tension, value: Math.min(100, s.tension.value + gain) } }
  } else {
    const candy = content.balance.quests.substituteRareCandy
    s = patch(s, f.id, x => ({ ...x, resources: addResources(x.resources, { [content.balance.roster.rareCandyResource]: candy }) }))
  }
  return { ...s, log: [...s.log, { turn: s.turn, type: 'quest-completed', faction: f.id, quest: quest.id, reward: quest.reward, substitute: !r.granted }] }
}

/** Advances one faction's quest as far as it goes now. */
export function advanceQuest(state: GameState, faction: FactionId, content: ContentPack): GameState {
  let s = state
  for (;;) {
    const f = factionOf(s, faction)
    const quest = questOf(f, content)
    const step = currentStep(f, content)
    if (!quest || !step || f.defeated) return s
    const r = evaluate(s, f, step, content)
    s = r.state
    if (!r.done) return s
    const next = f.quest!.step + 1
    const done = next >= quest.steps.length
    s = patch(s, faction, x => ({ ...x, quest: { ...x.quest!, step: next, done } }))
    s = { ...s, log: [...s.log, { turn: s.turn, type: 'quest-step', faction, quest: quest.id, step: next }] }
    if (done) return reward(s, factionOf(s, faction), quest, content)
    const upcoming = quest.steps[next]!
    if (upcoming.type === 'defeat-bosses') {
      for (const { boss, nodeId } of availableBosses(s, faction, content)) {
        s = { ...s, log: [...s.log, { turn: s.turn, type: 'boss-appeared', faction, boss: boss.id, nodeId }] }
      }
    }
  }
}

/** Month end (quests-victory phase, before victory checks). */
export function advanceQuests(state: GameState, content: ContentPack): GameState {
  // A defeated faction's quest stops (Codex #5-1: no new hideouts for a fallen faction).
  return state.factions.reduce((s, f) => (f.defeated ? s : advanceQuest(s, f.id, content)), state)
}

export function validateBoss(state: GameState, cmd: ChallengeBoss, content: ContentPack): string | null {
  const target = availableBosses(state, cmd.faction, content).find(b => b.boss.id === cmd.bossId)
  if (!target) return `boss "${cmd.bossId}" is not available`
  return squadChallengeProblem(state, cmd.faction, cmd.squadId, target.nodeId, `boss:${cmd.bossId}`, cmd.units) ?? validateDeploy(state, cmd.faction, cmd.units, 'league', content)
}

/** The special boss battle as the faction can know it in advance (AI prediction; fixed public seed). */
export function bossSetup(state: GameState, faction: FactionId, bossId: string, tactic: ChallengeBoss['tactic'], units: ChallengeBoss['units'], content: ContentPack): BattleSetup {
  const boss = content.bosses.find(b => b.id === bossId)!
  const f = factionOf(state, faction)
  const team = resolveTeam(boss.team, createRng(0), f.starterSpecies)
  const levels = spreadLevels(content.balance.quests.bossLevels, team.members.length)
  return {
    kind: 'league',
    attacker: { faction, commander: f.trainerId, tactic, modifiers: factionModifiers(f, content), units: ownUnits(state, faction, units) },
    defender: { faction: null, commander: null, tactic: 'type-advantage', modifiers: { damageDealt: 1, damageTaken: 1 }, units: npcUnits(team.members.map((m, k) => ({ ...m, level: levels[k]! })), 'defender', 'league', `boss-${boss.id}`, content) },
  }
}

export function challengeBossWithLogs(state: GameState, cmd: ChallengeBoss, content: ContentPack): { state: GameState; logs: BattleLog[] } {
  const boss = content.bosses.find(b => b.id === cmd.bossId)!
  const f = factionOf(state, cmd.faction)
  let s = markChallenge(state, cmd.faction, cmd.squadId, `boss:${boss.id}`)
  const team = resolveTeam(boss.team, s.rng, f.starterSpecies)
  s = { ...s, rng: team.rng }
  const levels = spreadLevels(content.balance.quests.bossLevels, team.species.length)
  const setup: BattleSetup = {
    kind: 'league',
    attacker: { faction: cmd.faction, commander: f.trainerId, tactic: cmd.tactic, modifiers: factionModifiers(f, content), units: ownUnits(s, cmd.faction, cmd.units) },
    defender: { faction: null, commander: null, tactic: 'type-advantage', modifiers: { damageDealt: 1, damageTaken: 1 }, units: npcUnits(team.members.map((m, k) => ({ ...m, level: levels[k]! })), 'defender', 'league', `boss-${boss.id}`, content) },
  }
  const out = simulateBattle(setup, s.rng, content)
  const before = s
  s = applyBattleResult({ ...s, rng: out.rng }, out.log, { attacker: cmd.faction, defender: null }, content)
  s = shareBenchExp(before, s, cmd.faction, cmd.squadId, cmd.units.map(u => u.pokemonId), content)
  if (out.log.result.winner !== 'attacker') {
    return { state: { ...s, log: [...s.log, { turn: s.turn, type: 'league-challenge-failed', faction: cmd.faction, stage: `boss:${boss.id}`, penalty: 0 }] }, logs: [out.log] }
  }
  s = patch(s, cmd.faction, x => ({
    ...x,
    quest: { ...x.quest!, bossesDefeated: [...x.quest!.bossesDefeated, boss.id], items: boss.drops ? [...x.quest!.items, boss.drops] : x.quest!.items },
  }))
  s = { ...s, log: [...s.log, { turn: s.turn, type: 'boss-defeated', faction: cmd.faction, boss: boss.id, item: boss.drops ?? null }] }
  return { state: advanceQuest(s, cmd.faction, content), logs: [out.log] }
}

export const challengeBoss: CommandHandler<ChallengeBoss> = {
  validate: validateBoss,
  apply: (state, cmd, content) => challengeBossWithLogs(state, cmd, content).state,
}

/** Whether a species counts as a legend (registry rules). */
export { isLegend }
