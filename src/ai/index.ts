/**
 * AI factions (module `ai`, plan-phase6). Rule-based utility AI: every month each AI faction plans
 * (./plan.ts) over five domains and issues the same Commands as the player through issueCommand.
 *  - economy (./domains/economy.ts, AI-4) · power (./domains/power.ts, AI-5)
 *  - league (./domains/league.ts, AI-6) · military (./domains/military.ts, AI-7)
 *  - quest (./domains/quest.ts, AI-8) · trainer leanings and bias limits (balance.ai, AI-9)
 * It sees what the player could see (map, scouted defenders, news log); predictions use public
 * seeds, never the game RNG (A9). Deterministic: the same state gives the same commands.
 */
import type { ContentPack } from '../content/load.ts'
import type { FactionId, GameState } from '../core/types.ts'
import { planFormation } from '../systems/battle/formation.ts'
import { commandBlocker, issueCommand } from '../systems/index.ts'
import { economy } from './domains/economy.ts'
import { league } from './domains/league.ts'
import { military } from './domains/military.ts'
import { power } from './domains/power.ts'
import { quest } from './domains/quest.ts'
import { planMonth, type Domain, type Generator, type TraceEntry } from './plan.ts'
import { readyMons } from './util.ts'

export interface AiOptions {
  /** League and quest play (default on; tests switch it off). */
  league?: boolean
  /** Military play (default on). */
  conquest?: boolean
  /** Sim only: mock battles per AI faction per month (stand-in opponents for level reports). */
  mockBattles?: number
  /** Sim only: opponent level for those mock battles, from the month (turn) and the team's average level. */
  mockEnemyLevel?: (turn: number, teamLevel: number) => number
  /** Receives every planned action (sim reports, A7d). */
  trace?: TraceEntry[]
}

/** The phase 6 domains; the options switch domains off for tests and sims. */
export const aiGenerators = (opts: AiOptions): Record<Domain, Generator> => ({
  economy,
  power,
  league: (s, ctx) => ((opts.league ?? true) ? league(s, ctx) : []),
  military: (s, ctx) => ((opts.conquest ?? true) ? military(s, ctx) : []),
  quest: (s, ctx) => ((opts.league ?? true) ? quest(s, ctx) : []),
})

/** Sim only: the best 10 battle-ready pokemon in the A4 formation against a sample army. */
function mockBattleOrder(state: GameState, content: ContentPack, faction: FactionId, enemyLevel?: (turn: number, teamLevel: number) => number) {
  const g = content.balance.battle.grids.mock!
  const ready = readyMons(state, state.factions.find(x => x.id === faction)!).slice(0, g.maxUnits)
  const units = planFormation(ready.map(p => ({ pokemonId: p.id, species: p.species })), 'attacker', 'mock', content)
  const teamLevel = ready.length ? Math.round(ready.reduce((a, p) => a + p.level, 0) / ready.length) : 1
  const level = enemyLevel?.(state.turn, teamLevel)
  return { type: 'mock-battle' as const, faction, tactic: 'aggressive' as const, units, ...(level ? { enemyLevel: Math.max(1, Math.min(100, level)) } : {}) }
}

/** Runs every AI faction's decisions for the current month (call before advanceMonth). */
export function playAiTurn(state: GameState, content: ContentPack, opts: AiOptions = {}): GameState {
  let s = state
  const generators = aiGenerators(opts)
  for (const f of state.factions) {
    if (f.controller !== 'ai' || f.defeated || s.status !== 'playing') continue
    const plan = planMonth(s, { content, faction: f.id, budget: { left: content.balance.ai.mockPerTurn } }, generators)
    s = plan.state
    opts.trace?.push(...plan.trace)
    for (let i = 0; i < (opts.mockBattles ?? 0); i++) {
      const cmd = mockBattleOrder(s, content, f.id, opts.mockEnemyLevel)
      if (commandBlocker(s, cmd, content) === null) s = issueCommand(s, cmd, content)
    }
  }
  return s
}
