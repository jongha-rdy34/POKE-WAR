/**
 * Phase 15 T1: rewards the receiver picks (spec/SPEC-delta-sinnoh-trainers.md, content/rewards.json).
 *  - A slot picks `pick` of its pool; an alternative is a list of slots; every combination of every
 *    alternative is one option (a bundle of pokemon at their levels, plus pokedollars).
 *  - A legend another faction already holds (or that is in the registry) is left out; each missing
 *    pick becomes `substitutePokedollar` (legends registry, T6).
 *  - One option: received at once. Several: the player picks (a pending reward, command
 *    choose-reward); the AI picks at once by priority (legends first, then base stat total).
 *  - At the moment of receiving, a legend taken meanwhile, or a full roster, also becomes pokedollars.
 */
import type { ContentPack } from '../../content/load.ts'
import type { RewardSlot } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, FactionId, GameState, PendingReward, RewardBundle } from '../../core/types.ts'
import { addResources } from '../economy/income.ts'
import { addPokemon } from '../roster/pokemon.ts'
import { grantLegend } from './quests.ts'

const isLegend = (sp: string, content: ContentPack) => !!(content.species[sp]?.isLegendary || content.species[sp]?.isMythical)
const holdsLegend = (state: GameState, sp: string) => state.legends[sp] !== undefined || state.factions.some(f => f.pokemon.some(p => p.species === sp))

function combinations<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]]
  if (items.length < k) return []
  const [head, ...rest] = items as [T, ...T[]]
  return [...combinations(rest, k - 1).map(c => [head, ...c]), ...combinations(rest, k)]
}

/** Every option of these alternatives with the legends still free; `level(sp, slotLevel)` gives each level. */
export function rewardOptions(alternatives: readonly (readonly RewardSlot[])[], state: GameState, content: ContentPack, level: (species: string, slotLevel: number | null) => number): RewardBundle[] {
  const sub = content.rewards.substitutePokedollar
  const out: RewardBundle[] = []
  for (const alt of alternatives) {
    let bundles: RewardBundle[] = [{ species: [], pokedollar: 0 }]
    for (const slot of alt) {
      const free = slot.pool.filter(sp => !isLegend(sp, content) || !holdsLegend(state, sp))
      const k = Math.min(slot.pick, free.length)
      const missing = slot.pick - k
      const picks = combinations(free, k)
      bundles = bundles.flatMap(b => picks.map(c => ({ species: [...b.species, ...c.map(sp => ({ id: sp, level: level(sp, slot.level) }))], pokedollar: b.pokedollar + missing * sub })))
    }
    out.push(...bundles)
  }
  // The same bundle from two alternatives (e.g. nothing left at all) once.
  const seen = new Set<string>()
  return out.filter(b => { const key = JSON.stringify(b); if (seen.has(key)) return false; seen.add(key); return true })
}

/** AI priority: Arceus and legends first, then the strongest pokemon (base stat total), then pokedollars. */
export function aiPick(options: readonly RewardBundle[], content: ContentPack): number {
  const score = (b: RewardBundle) => b.species.reduce((a, s) => {
    const sp = content.species[s.id]!
    const total = Object.values(sp.baseStats).reduce((x, y) => x + y, 0)
    return a + total + (sp.isMythical ? 2000 : sp.isLegendary ? 1000 : 0)
  }, 0) + b.pokedollar / 10
  let best = 0
  options.forEach((b, i) => { if (score(b) > score(options[best]!)) best = i })
  return best
}

/** Receives one option now (legends through the registry; what cannot join becomes pokedollars). */
export function grantBundle(state: GameState, faction: FactionId, bundle: RewardBundle, title: string, via: string, content: ContentPack): GameState {
  let s = state
  let pokedollar = bundle.pokedollar
  const got: string[] = []
  for (const { id, level } of bundle.species) {
    if (isLegend(id, content)) {
      const r = grantLegend(s, faction, id, level, via, content)
      s = r.state
      if (r.granted) got.push(id); else pokedollar += content.rewards.substitutePokedollar
    } else {
      const r = addPokemon(s, faction, id, level, content)
      s = r.state
      if (r.added) got.push(id); else pokedollar += content.rewards.substitutePokedollar
    }
  }
  if (pokedollar) s = { ...s, factions: s.factions.map(f => (f.id === faction ? { ...f, resources: addResources(f.resources, { pokedollar }) } : f)) }
  return { ...s, log: [...s.log, { turn: s.turn, type: 'reward-granted', faction, title, species: got, pokedollar }] }
}

/** Offers a reward: received at once with one option or for the AI; otherwise it waits for the player. */
export function offerReward(state: GameState, faction: FactionId, reward: PendingReward, via: string, content: ContentPack): GameState {
  if (!reward.options.length) return state
  const f = state.factions.find(x => x.id === faction)!
  if (reward.options.length === 1 || f.controller === 'ai') {
    const pick = reward.options.length === 1 ? 0 : aiPick(reward.options, content)
    return grantBundle(state, faction, reward.options[pick]!, reward.title, via, content)
  }
  const s: GameState = { ...state, factions: state.factions.map(x => (x.id === faction ? { ...x, pendingRewards: [...(x.pendingRewards ?? []), reward] } : x)) }
  return { ...s, log: [...s.log, { turn: s.turn, type: 'reward-offered', faction, rewardId: reward.id, title: reward.title }] }
}

type ChooseReward = Extract<Command, { type: 'choose-reward' }>

export const chooseReward: CommandHandler<ChooseReward> = {
  validate(state, cmd) {
    const r = state.factions.find(f => f.id === cmd.faction)!.pendingRewards?.find(x => x.id === cmd.rewardId)
    if (!r) return `no reward "${cmd.rewardId}" to pick`
    if (!Number.isInteger(cmd.option) || cmd.option < 0 || cmd.option >= r.options.length) return 'no such reward option'
    return null
  },
  apply(state, cmd, content) {
    const r = state.factions.find(f => f.id === cmd.faction)!.pendingRewards!.find(x => x.id === cmd.rewardId)!
    const s: GameState = { ...state, factions: state.factions.map(f => (f.id === cmd.faction ? { ...f, pendingRewards: (f.pendingRewards ?? []).filter(x => x.id !== cmd.rewardId) } : f)) }
    return grantBundle(s, cmd.faction, r.options[cmd.option]!, r.title, `reward:${r.id}`, content)
  },
}

/** Month start (income phase): Chosen One stages by the top-6 average, each once (T1). */
export function checkMilestones(state: GameState, content: ContentPack, top6: (s: GameState, faction: FactionId) => number): GameState {
  let s = state
  for (const f of state.factions) {
    const stages = content.rewards.milestones[f.trainerId]
    if (!stages || f.defeated) continue
    const avg = top6(s, f.id)
    for (const st of stages) {
      const cur = s.factions.find(x => x.id === f.id)!
      if (avg < st.atTop6 || (cur.milestones ?? []).includes(st.atTop6)) continue
      s = { ...s, factions: s.factions.map(x => (x.id === f.id ? { ...x, milestones: [...(x.milestones ?? []), st.atTop6] } : x)) }
      const lv = Math.min(100, Math.round(avg))
      const options = st.alternatives ? rewardOptions(st.alternatives, s, content, (_sp, l) => l ?? lv) : []
      if (st.pokedollar) options.push({ species: [], pokedollar: st.pokedollar })
      s = offerReward(s, f.id, { id: `milestone-${st.atTop6}`, title: st.title, options }, `milestone:${st.atTop6}`, content)
    }
  }
  return s
}
