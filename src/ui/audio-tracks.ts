/**
 * playtest-8 S1: which battle music plays — from the pre-battle screen on (pure; mapping in
 * content/audio-map.json, sources in content/assets-sources.json).
 *  - gym → that league region's gym track; elite four / champion → the league region's track
 *  - another faction (invasion or defence against its squads) → the opponent region's champion track
 *  - wild (an unowned node, rebels or an uprising, a garrison) → the node region's wild track
 *  - a legend on the field → its own theme (super legends first, then the opponent's); in gym and
 *    league battles only an opponent's legend changes the music (interpretation, reported)
 *  - special boss → the boss track
 * A missing track falls back step by step: region track → region theme (champion, war, wild) → common.
 */
import audioMap from '../../content/audio-map.json'
import presentation from '../../content/presentation.json'
import type { ContentPack } from '../content/load.ts'
import type { BattleReplay, GameState } from '../core/types.ts'
import { scoutDefenders } from '../systems/conquest/invade.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import type { BattlePurpose } from './store.ts'

export type BgmId = string
type Slot = 'gym' | 'eliteFour' | 'champion' | 'wild' | 'legend'
type RegionTracks = Record<Slot | 'theme', string | null>
const REGIONS = audioMap.regions as Record<string, RegionTracks>
const LEGENDS = audioMap.legends as Record<string, string | null>
const COMMON = audioMap.common as Record<Slot | 'boss', string>
const TIERS = (presentation as { tiers: Record<string, string> }).tiers

export interface Situation {
  kind: 'gym' | 'eliteFour' | 'champion' | 'war' | 'wild' | 'boss'
  /** The region whose music fits: the league's, the opponent's, or the node's. */
  region: string | null
  /** Legendary or mythical pokemon on the field (`theirs`: on the opponent's side). */
  legends: { species: string; theirs: boolean }[]
}

export function bgmFor(s: Situation): BgmId {
  if (s.kind === 'boss') return COMMON.boss
  const r = s.region ? REGIONS[s.region] : undefined
  const counted = s.kind === 'war' || s.kind === 'wild' ? s.legends : s.legends.filter(l => l.theirs)
  if (counted.length) {
    const rank = (l: { species: string; theirs: boolean }) => (TIERS[l.species] === 'box' ? 0 : 2) + (l.theirs ? 0 : 1)
    const top = [...counted].sort((a, b) => rank(a) - rank(b))[0]!
    return LEGENDS[top.species] ?? r?.legend ?? COMMON.legend
  }
  switch (s.kind) {
    case 'gym': return r?.gym ?? COMMON.gym
    case 'eliteFour': return r?.eliteFour ?? COMMON.eliteFour
    case 'champion': case 'war': return r?.champion ?? r?.theme ?? COMMON.champion
    case 'wild': return r?.wild ?? r?.theme ?? COMMON.wild
  }
}

const isLegend = (species: string, content: ContentPack) => !!(content.species[species]?.isLegendary || content.species[species]?.isMythical)

/** Who is on the field: the battle logs when fought, else the scouted defenders and the squad. */
function legendsOf(logs: readonly BattleLog[], mine: 'attacker' | 'defender', fallback: { species: string; theirs: boolean }[], content: ContentPack) {
  if (!logs.length) return fallback.filter(l => isLegend(l.species, content))
  return logs.flatMap(l => l.units).filter(u => isLegend(u.species, content)).map(u => ({ species: u.species, theirs: u.side !== mine }))
}

/** The situation of a battle the player prepares (pre-battle) or fights (with its logs). */
export function situationFor(purpose: BattlePurpose, game: GameState, content: ContentPack, logs: readonly BattleLog[] = []): Situation {
  const me = game.factions.find(f => f.controller === 'player')!
  const squad = 'squadId' in purpose ? me.squads.find(q => q.id === purpose.squadId) : undefined
  const mine = (squad?.pokemonIds ?? []).map(id => ({ species: me.pokemon.find(p => p.id === id)?.species ?? '', theirs: false }))
  switch (purpose.kind) {
    case 'boss': return { kind: 'boss', region: null, legends: [] }
    case 'gym': {
      const region = Object.values(content.leagues).find(l => l.gyms.some(g => g.id === purpose.gymId))?.region ?? me.id
      return { kind: 'gym', region, legends: legendsOf(logs, 'attacker', mine, content) }
    }
    case 'league': return { kind: purpose.opponent === 'champion' ? 'champion' : 'eliteFour', region: me.id, legends: legendsOf(logs, 'attacker', mine, content) }
    case 'mock': return { kind: 'wild', region: me.id, legends: legendsOf(logs, 'attacker', mine, content) }
    case 'invasion': {
      const scout = scoutDefenders(game, purpose.target, content)
      const rebels = game.rebellions.some(r => r.nodeId === purpose.target)
      const theirs = scout.members.map(m => ({ species: m.species, theirs: true }))
      const legends = legendsOf(logs, 'attacker', [...mine, ...theirs], content)
      if (scout.faction && scout.stationed && !rebels) return { kind: 'war', region: scout.faction, legends }
      return { kind: 'wild', region: content.nodeIndex[purpose.target]?.regionId ?? null, legends }
    }
  }
}

/** A replayed battle: the side that is not the player's is the opponent (the defender when neither is). */
export function replaySituation(replay: BattleReplay, nodeId: string | null, game: GameState, log: BattleLog | null, content: ContentPack): Situation {
  const me = game.factions.find(f => f.controller === 'player')?.id
  const { attacker, defender } = replay.setup
  const mine: 'attacker' | 'defender' = defender.faction === me ? 'defender' : 'attacker'
  const opponent = mine === 'attacker' ? defender : attacker
  const all = log ? [] : [...attacker.units.map(u => ({ species: u.species, theirs: mine !== 'attacker' })), ...defender.units.map(u => ({ species: u.species, theirs: mine !== 'defender' }))]
  const legends = legendsOf(log ? [log] : [], mine, all, content)
  const garrison = opponent.units.every(u => u.pokemonId.startsWith('garrison-'))
  if (opponent.faction && !garrison) return { kind: 'war', region: opponent.faction, legends }
  return { kind: 'wild', region: (nodeId && content.nodeIndex[nodeId]?.regionId) || opponent.faction, legends }
}
