/**
 * league: gym challenges and the elite four → champion run (SPEC-start-and-league §2–4, SPEC-battle §8).
 * Battles use the shared engine with kind `league` (6:6). *WithLogs variants also return the logs for replay.
 */
import type { ContentPack } from '../../content/load.ts'
import type { Gym } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, Faction, GameState } from '../../core/types.ts'
import { addResources } from '../economy/income.ts'
import { applyBattleResult } from '../battle/apply.ts'
import { createRng } from '../../core/rng.ts'
import { npcUnits, ownUnits, validateDeploy, type NpcMember } from '../battle/deploy.ts'
import { simulateBattle } from '../battle/simulate.ts'
import type { BattleLog, BattleSetup, Tactic } from '../battle/types.ts'
import { abilityValue, factionModifiers } from '../trainers/abilities.ts'
import { claimChampionLegend } from '../trainers/quests.ts'
import { markChallenge, squadChallengeProblem } from '../conquest/squads.ts'
import { gymTeam, resolveTeam, spreadLevels } from './teams.ts'

type ChallengeGym = Extract<Command, { type: 'challenge-gym' }>
type ChallengeLeague = Extract<Command, { type: 'challenge-league' }>


const factionOf = (s: GameState, id: string) => s.factions.find(f => f.id === id)!
const patch = (s: GameState, id: string, fn: (f: Faction) => Faction): GameState => ({ ...s, factions: s.factions.map(f => (f.id === id ? fn(f) : f)) })
/** Brendan/May "관장의 자녀" from balance.trainers: normal-type gyms clear without a battle (Codex N2). */
const autoClears = (f: Faction, gym: Gym, content: ContentPack) => abilityValue(f, 'autoClearNormalGym', content) > 0 && gym.type === 'normal'

function findGym(gymId: string, content: ContentPack): Gym | undefined {
  for (const l of Object.values(content.leagues)) {
    const g = l.gyms.find(x => x.id === gymId)
    if (g) return g
  }
  return undefined
}

/** Elite four / champion: once a month per faction (no location, R4). */
function sharedChecks(state: GameState, f: Faction, content: ContentPack): string | null {
  const per = content.balance.league.challengesPerMonth
  if (per <= 1 && f.league.lastChallengeTurn === state.turn) return 'already challenged this month'
  return null
}

export function validateGym(state: GameState, cmd: ChallengeGym, content: ContentPack): string | null {
  const f = factionOf(state, cmd.faction)
  const gym = findGym(cmd.gymId, content)
  if (!gym) return `unknown gym "${cmd.gymId}"`
  if (state.nodes.find(n => n.id === gym.nodeId)?.owner !== cmd.faction) return 'gym is not in your territory'
  if (f.badges < gym.unlockBadges) return `gym opens after ${gym.unlockBadges} badges`
  if (f.league.gymsBeaten.includes(gym.id)) return 'gym already beaten'
  const auto = autoClears(f, gym, content)
  const squad = squadChallengeProblem(state, cmd.faction, cmd.squadId, gym.nodeId, `gym:${gym.id}`, auto ? null : cmd.units)
  if (squad) return squad
  return auto ? null : validateDeploy(state, cmd.faction, cmd.units, 'league', content)
}

export function battleSetup(state: GameState, faction: string, tactic: Tactic, units: ChallengeGym['units'], npc: NpcMember[], npcTactic: Tactic, prefix: string, content: ContentPack): BattleSetup {
  const f = factionOf(state, faction)
  return {
    kind: 'league',
    attacker: { faction, commander: f.trainerId, tactic, modifiers: factionModifiers(f, content), units: ownUnits(state, faction, units) },
    defender: { faction: null, commander: null, tactic: npcTactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units: npcUnits(npc, 'defender', 'league', prefix, content) },
  }
}

/**
 * A failed challenge costs pokedollars. Brendan/May's "gym leader's child" waives it for gym
 * challenges only; elite four and champion runs always pay (Codex review CX1).
 */
function fail(state: GameState, faction: string, stage: string, content: ContentPack, kind: 'gym' | 'league'): GameState {
  const f = factionOf(state, faction)
  const noPenalty = kind === 'gym' && abilityValue(f, 'gymFailPenaltyWaived', content) > 0
  const have = f.resources.pokedollar ?? 0
  const penalty = noPenalty ? 0 : have - Math.floor(have * (1 - content.balance.league.failPenaltyPokedollar))
  const s = patch(state, faction, x => ({ ...x, resources: { ...x.resources, pokedollar: have - penalty } }))
  return { ...s, log: [...s.log, { turn: s.turn, type: 'league-challenge-failed', faction, stage, penalty }] }
}

export function challengeGymWithLogs(state: GameState, cmd: ChallengeGym, content: ContentPack): { state: GameState; logs: BattleLog[] } {
  const gym = findGym(cmd.gymId, content)!
  const f0 = factionOf(state, cmd.faction)
  let s = markChallenge(state, cmd.faction, cmd.squadId, `gym:${gym.id}`)
  const team = gymTeam(gym, f0.badges, f0.trainerId, content.balance)
  const win = (st: GameState, auto: boolean): GameState => {
    const next = patch(st, cmd.faction, f => ({
      ...f,
      badges: f.badges + 1,
      // Red: extra pokeballs per gym (gymRewardPokeballs).
      resources: addResources(f.resources, addResources(content.balance.league.gymReward, { pokeballs: abilityValue(f, 'gymRewardPokeballs', content) })),
      league: { ...f.league, gymsBeaten: [...f.league.gymsBeaten, gym.id] },
    }))
    return { ...next, log: [...next.log, { turn: next.turn, type: 'gym-cleared', faction: cmd.faction, gymId: gym.id, leader: team.leader, badges: factionOf(next, cmd.faction).badges, auto }] }
  }
  if (autoClears(f0, gym, content)) return { state: win(s, true), logs: [] }

  const setup = battleSetup(s, cmd.faction, cmd.tactic, cmd.units, team.members, 'defensive', `gym-${gym.id}`, content)
  const out = simulateBattle(setup, s.rng, content)
  s = applyBattleResult({ ...s, rng: out.rng }, out.log, { attacker: cmd.faction, defender: null }, content)
  return { state: out.log.result.winner === 'attacker' ? win(s, false) : fail(s, cmd.faction, `gym:${gym.id}`, content, 'gym'), logs: [out.log] }
}

/** The gym battle `faction` would fight now (AI prediction, A3); null when the gym clears itself. */
export function gymSetup(state: GameState, faction: string, gymId: string, tactic: Tactic, units: ChallengeGym['units'], content: ContentPack): BattleSetup | null {
  const gym = findGym(gymId, content)!
  const f = factionOf(state, faction)
  if (autoClears(f, gym, content)) return null
  return battleSetup(state, faction, tactic, units, gymTeam(gym, f.badges, f.trainerId, content.balance).members, 'defensive', `gym-${gym.id}`, content)
}

/**
 * The elite four and champion battles as the faction can know them in advance (AI prediction):
 * seeded "one of" picks are resolved with a fixed public seed, not the game's RNG (A9).
 */
export function leagueSetups(state: GameState, faction: string, tactic: Tactic, units: ChallengeLeague['units'], content: ContentPack): BattleSetup[] {
  const f = factionOf(state, faction)
  const league = content.leagues[f.id]!
  const L = content.balance.league
  const opponents = [...league.eliteFour.map(m => ({ team: m.team, levels: L.eliteFourLevels })), { team: league.champions[f.trainerId]!.team, levels: L.championLevels }]
  return opponents.map((o, i) => {
    const team = resolveTeam(o.team, createRng(0), f.starterSpecies)
    const levels = spreadLevels(o.levels, team.members.length)
    return battleSetup(state, faction, tactic, units, team.members.map((m, k) => ({ ...m, level: levels[k]! })), 'type-advantage', `league-${i}`, content)
  })
}

export function validateLeague(state: GameState, cmd: ChallengeLeague, content: ContentPack): string | null {
  const f = factionOf(state, cmd.faction)
  const league = content.leagues[f.id]
  if (!league) return 'no league for this region'
  if (!league.gyms.every(g => f.league.gymsBeaten.includes(g.id))) return 'needs all 8 badges of your league'
  if (f.league.champion) return 'already champion'
  return sharedChecks(state, f, content) ?? validateDeploy(state, cmd.faction, cmd.units, 'league', content)
}

/** Elite four (4 battles, HP carried) then the champion; stops at the first loss. */
export function challengeLeagueWithLogs(state: GameState, cmd: ChallengeLeague, content: ContentPack): { state: GameState; logs: BattleLog[] } {
  const L = content.balance.league
  const f0 = factionOf(state, cmd.faction)
  const league = content.leagues[f0.id]!
  const champ = league.champions[f0.trainerId]!
  let s = patch(state, cmd.faction, f => ({ ...f, league: { ...f.league, lastChallengeTurn: state.turn } }))
  const logs: BattleLog[] = []
  const opponents = [...league.eliteFour.map((m, i) => ({ ...m, kind: 'e4' as const, index: i })), { ...champ, kind: 'champion' as const, index: 4 }]

  for (const opp of opponents) {
    const team = resolveTeam(opp.team, s.rng, factionOf(s, cmd.faction).starterSpecies)
    const levels = spreadLevels(opp.kind === 'e4' ? L.eliteFourLevels : L.championLevels, team.species.length)
    s = { ...s, rng: team.rng }
    const setup = battleSetup(s, cmd.faction, cmd.tactic, cmd.units, team.members.map((m, k) => ({ ...m, level: levels[k]! })), 'type-advantage', `league-${opp.index}`, content)
    if (setup.attacker.units.length === 0) return { state: fail(s, cmd.faction, `league:${opp.name}`, content, 'league'), logs }
    const out = simulateBattle(setup, s.rng, content)
    s = applyBattleResult({ ...s, rng: out.rng }, out.log, { attacker: cmd.faction, defender: null }, content)
    logs.push(out.log)
    if (out.log.result.winner !== 'attacker') return { state: fail(s, cmd.faction, `league:${opp.name}`, content, 'league'), logs }
    if (opp.kind === 'e4') {
      s = patch(s, cmd.faction, f => ({ ...f, league: { ...f.league, eliteFourBest: Math.max(f.league.eliteFourBest, opp.index + 1) } }))
      // Red: rare candy per elite four member (eliteFourRewardRareCandy).
      const candy = abilityValue(factionOf(s, cmd.faction), 'eliteFourRewardRareCandy', content)
      if (candy) s = patch(s, cmd.faction, f => ({ ...f, resources: addResources(f.resources, { [content.balance.roster.rareCandyResource]: candy }) }))
      s = { ...s, log: [...s.log, { turn: s.turn, type: 'elite-four-member-defeated', faction: cmd.faction, index: opp.index, name: opp.name }] }
      if (opp.index === 3) {
        s = patch(s, cmd.faction, f => ({ ...f, league: { ...f.league, eliteFourCleared: true } }))
        s = { ...s, log: [...s.log, { turn: s.turn, type: 'elite-four-cleared', faction: cmd.faction }] }
      }
    } else {
      s = patch(s, cmd.faction, f => ({ ...f, league: { ...f.league, champion: true } }))
      s = { ...s, log: [...s.log, { turn: s.turn, type: 'became-champion', faction: cmd.faction, defeated: opp.name }] }
      s = claimChampionLegend(s, cmd.faction, content)
    }
  }
  return { state: s, logs }
}

export const challengeGym: CommandHandler<ChallengeGym> = {
  validate: validateGym,
  apply: (state, cmd, content) => challengeGymWithLogs(state, cmd, content).state,
}

export const challengeLeague: CommandHandler<ChallengeLeague> = {
  validate: validateLeague,
  apply: (state, cmd, content) => challengeLeagueWithLogs(state, cmd, content).state,
}
