/**
 * conquest C3: end of the game (SPEC 승리).
 *  - Losing the capital starts a countdown; not retaken within `capitalRecoveryTurns` months →
 *    the faction is defeated (the player's defeat ends the game) and the capital's holder absorbs
 *    every node it still owns (SPEC-delta-playtest2 C): rebels, uprisings and hideouts there stay,
 *    only the owner changes (forces that rose against the fallen faction now face the new owner);
 *    regions new to the absorber start at the occupied stability (syncStabilityRegions).
 *  - Conquest: one faction holds every other region's capital.
 *  - Deadline: at the last month the highest score wins.
 * Score = nodes × 10 + 도감 (species ever owned) + badges × 5 + average stability (SPEC, U9).
 */
import type { ContentPack } from '../../content/load.ts'
import type { FactionId, GameResult, GameState } from '../../core/types.ts'
import { averageStability, syncStabilityRegions } from '../unrest/stability.ts'
import { ownerOf, patchFaction } from './squads.ts'

/** playtest-7 C6: each part of the score, as counted and as points (the story screen's table). */
export interface ScoreBreakdown { nodes: number; species: number; badges: number; stability: number; points: { nodes: number; species: number; badges: number; stability: number }; total: number }

export function scoreBreakdown(state: GameState, faction: FactionId, content: ContentPack): ScoreBreakdown {
  const S = content.balance.conquest.score
  const f = state.factions.find(x => x.id === faction)!
  const nodes = state.nodes.filter(n => n.owner === faction).length
  const stability = Math.round(averageStability(f))
  const points = { nodes: nodes * S.perNode, species: f.dex.length * S.perSpecies, badges: f.badges * S.perBadge, stability }
  return { nodes, species: f.dex.length, badges: f.badges, stability, points, total: points.nodes + points.species + points.badges + points.stability }
}

export function scoreOf(state: GameState, faction: FactionId, content: ContentPack): number {
  return scoreBreakdown(state, faction, content).total
}

export function scores(state: GameState, content: ContentPack): Record<FactionId, number> {
  return Object.fromEntries(state.factions.map(f => [f.id, scoreOf(state, f.id, content)]))
}

/** Highest score; ties go to the faction listed first (content order). */
function leader(state: GameState, all: Record<FactionId, number>): FactionId {
  return state.factions.filter(f => !f.defeated).reduce((best, f) => (all[f.id]! > all[best.id]! ? f : best)).id
}

function end(state: GameState, result: GameResult, reason: 'conquest' | 'defeat'): GameState {
  return { ...state, status: 'ended', result, log: [...state.log, { turn: state.turn, type: 'game-ended', reason, winner: result.winner }] }
}

/** All nodes of the fallen faction pass to `by` (playtest-2 C). */
export function absorb(state: GameState, fallen: FactionId, by: FactionId, content: ContentPack): GameState {
  const nodes = state.nodes.filter(n => n.owner === fallen).map(n => n.id)
  const moved = new Set(nodes)
  const s: GameState = {
    ...state,
    nodes: state.nodes.map(n => (moved.has(n.id) ? { ...n, owner: by } : n)),
    // Codex #5-1: every force that rose against the fallen faction now faces the new owner — rebels
    // on ownerless nodes and the fallen faction's quest hideouts too (the new owner storms them).
    rebellions: state.rebellions.map(r => (r.against === fallen ? { ...r, against: by } : r)),
    // Its quest is over: active hideout records lose their force (kept valid as pending).
    factions: state.factions.map(f => (f.id === fallen && f.quest
      ? { ...f, quest: { ...f.quest, hideouts: f.quest.hideouts.map(h => (h.state === 'active' ? { ...h, node: null, state: 'pending' as const } : h)) } }
      : f)),
    log: nodes.length ? [...state.log, { turn: state.turn, type: 'region-absorbed', faction: by, from: fallen, nodes }] : state.log,
  }
  return syncStabilityRegions(s, content)
}

export function checkVictory(state: GameState, content: ContentPack): GameState {
  let s = state
  const limit = content.balance.conquest.capitalRecoveryTurns
  // 1. Capitals: countdown, recovery, defeat.
  for (const f of state.factions) {
    if (f.defeated) continue
    const capital = content.capitals[f.id]!
    const held = ownerOf(s, capital) === f.id
    if (held && f.capitalLostTurn !== null) {
      s = patchFaction(s, f.id, x => ({ ...x, capitalLostTurn: null }))
      s = { ...s, log: [...s.log, { turn: s.turn, type: 'capital-recovered', faction: f.id, nodeId: capital }] }
    } else if (!held && f.capitalLostTurn === null) {
      s = patchFaction(s, f.id, x => ({ ...x, capitalLostTurn: s.turn }))
      s = { ...s, log: [...s.log, { turn: s.turn, type: 'capital-lost', faction: f.id, nodeId: capital, deadline: s.turn + limit }] }
    } else if (!held && f.capitalLostTurn !== null && s.turn >= f.capitalLostTurn + limit) {
      s = patchFaction(s, f.id, x => ({ ...x, defeated: true, squads: [] }))
      s = { ...s, log: [...s.log, { turn: s.turn, type: 'faction-defeated', faction: f.id }] }
      const by = ownerOf(s, capital)
      if (by && by !== f.id) s = absorb(s, f.id, by, content)
      if (f.controller === 'player') return end(s, { reason: 'defeat', winner: null, scores: scores(s, content) }, 'defeat')
    }
  }
  // 2. Conquest: every other region's capital.
  for (const f of s.factions) {
    if (f.defeated) continue
    const others = Object.entries(content.capitals).filter(([region]) => region !== f.id)
    if (others.length && others.every(([, node]) => ownerOf(s, node) === f.id)) {
      return end(s, { reason: 'conquest', winner: f.id, scores: scores(s, content) }, 'conquest')
    }
  }
  // 3. Last month of a timed game: final scores (the core then ends the game).
  if (typeof s.length === 'number' && s.turn + 1 >= s.length) {
    const all = scores(s, content)
    s = { ...s, result: { reason: 'score', winner: leader(s, all), scores: all } }
  }
  return s
}
