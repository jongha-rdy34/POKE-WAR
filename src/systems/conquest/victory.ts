/**
 * conquest C3: end of the game (SPEC 승리).
 *  - Losing the capital starts a countdown; not retaken within `capitalRecoveryTurns` months →
 *    the faction is defeated (the player's defeat ends the game).
 *  - Conquest: one faction holds every other region's capital.
 *  - Deadline: at the last month the highest score wins.
 * Score = nodes × 10 + 도감 (species ever owned) + badges × 5 + average stability (SPEC, U9).
 */
import type { ContentPack } from '../../content/load.ts'
import type { FactionId, GameResult, GameState } from '../../core/types.ts'
import { averageStability } from '../unrest/stability.ts'
import { ownerOf, patchFaction } from './squads.ts'

export function scoreOf(state: GameState, faction: FactionId, content: ContentPack): number {
  const S = content.balance.conquest.score
  const f = state.factions.find(x => x.id === faction)!
  const nodes = state.nodes.filter(n => n.owner === faction).length
  const species = f.dex.length
  return nodes * S.perNode + species * S.perSpecies + f.badges * S.perBadge + Math.round(averageStability(f))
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
