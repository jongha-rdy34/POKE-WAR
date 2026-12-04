import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { playAiTurn } from '../../src/ai/index.ts'
import { caution, coolingDown, diminishing, outcomes, streakOf, thresholdFor } from '../../src/ai/memory.ts'
import { economy } from '../../src/ai/domains/economy.ts'
import { league } from '../../src/ai/domains/league.ts'
import { defensiveTarget, military, targetValue, threatened } from '../../src/ai/domains/military.ts'
import { planMonth, type Candidate } from '../../src/ai/plan.ts'
import { power } from '../../src/ai/domains/power.ts'
import { quest } from '../../src/ai/domains/quest.ts'
import type { AiContext } from '../../src/ai/plan.ts'
import { parseContentPack } from '../../src/content/load.ts'
import type { Faction, GameEvent, GameState } from '../../src/core/types.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { advanceMonth, newGame } from '../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const A = pack.balance.ai
/** A new game without the default squads (these tests replace the pokemon and place squads themselves). */
const start = (): GameState => {
  const s = newGame({ seed: 8, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'treecko' }, pack)
  return { ...s, factions: s.factions.map(f => ({ ...f, squads: [], nextSquadId: 1 })) }
}
const ctx = (faction = 'johto'): AiContext => ({ content: pack, faction, budget: { left: 0 } })
const fac = (s: GameState, id: string) => s.factions.find(f => f.id === id)!
const patch = (s: GameState, id: string, fn: (f: Faction) => Faction): GameState => ({ ...s, factions: s.factions.map(f => (f.id === id ? fn(f) : f)) })
const withLog = (s: GameState, events: GameEvent[]): GameState => ({ ...s, log: [...s.log, ...events] })
const army = (prefix: string, species: string, level: number, n = 10) => Array.from({ length: n }, (_, i) => makePokemon(`${prefix}${i}`, species, level, pack))

describe('memory: A7b losing streaks (from the public log)', () => {
  const fail = (turn: number, stage: string): GameEvent => ({ turn, type: 'league-challenge-failed', faction: 'johto', stage, penalty: 0 })
  it('two losses in a row: threshold + cautiousBonus, benched for cooldownMonths; each further loss escalates; a win resets', () => {
    let s = { ...start(), turn: 10 }
    s = withLog(s, [fail(8, 'gym:azalea'), fail(9, 'gym:azalea')])
    expect(streakOf(s, 'johto', 'gym').losses).toBe(2)
    expect(thresholdFor(s, 'johto', 'gym', pack)).toBeCloseTo(A.thresholds.gym + A.cautiousBonus)
    expect(coolingDown(s, 'johto', 'gym', pack)).toBe(true)
    expect(coolingDown({ ...s, turn: 9 + A.cooldownMonths }, 'johto', 'gym', pack)).toBe(false)
    s = withLog(s, [fail(12, 'gym:azalea')])
    expect(caution(s, 'johto', 'gym', pack)).toBe(2)
    expect(coolingDown({ ...s, turn: 12 + A.cooldownMonths }, 'johto', 'gym', pack)).toBe(true) // 2 steps → twice as long
    s = withLog(s, [{ turn: 20, type: 'gym-cleared', faction: 'johto', gymId: 'azalea', leader: 'x', badges: 1, auto: false }])
    expect(thresholdFor(s, 'johto', 'gym', pack)).toBe(A.thresholds.gym)
    expect(thresholdFor(s, 'johto', 'war', pack)).toBe(A.thresholds.war) // classes are separate
  })

  it('league runs count per battle: members beaten are wins, the battle that ends the run a loss', () => {
    const s = withLog(start(), [
      { turn: 3, type: 'elite-four-member-defeated', faction: 'johto', index: 0, name: 'a' },
      { turn: 3, type: 'elite-four-member-defeated', faction: 'johto', index: 1, name: 'b' },
      fail(3, 'league:c'),
    ])
    expect(outcomes(s, 'johto').filter(o => o.cls === 'league').map(o => o.won)).toEqual([true, true, false])
    expect(streakOf(s, 'johto', 'league').losses).toBe(1)
  })
})

describe('AI-4 economy (A7c diminishing)', () => {
  it('the same building upgraded within investWindow months scores investDiminish lower; the research lab is exempt while a quest needs it', () => {
    let s = patch({ ...start(), turn: 5 }, 'kanto', f => ({ ...f, badges: 3, resources: { ...f.resources, pokedollar: 100000 } }))
    const before = economy(s, ctx('kanto')).find(c => c.key === 'build:berry-farm')!.utility
    s = withLog(s, [{ turn: 4, type: 'building-upgraded', faction: 'kanto', building: 'berry-farm', level: 1 }])
    expect(diminishing(s, 'kanto', 'building:berry-farm', pack)).toBe(A.investDiminish)
    const after = economy(s, ctx('kanto')).find(c => c.key === 'build:berry-farm')!.utility
    expect(after).toBeLessThan(before * (A.investDiminish + 0.01))
    // Giovanni (kanto in this game?) — the quest domain asks for the lab regardless of recent upgrades.
    const gio = patch(s, 'kanto', f => ({ ...f, trainerId: 'giovanni', quest: { id: 'world-domination', step: 0, done: false, bossesDefeated: [], items: [], hideouts: [] } }))
    const lab = withLog(gio, [{ turn: 4, type: 'building-upgraded', faction: 'kanto', building: 'research-lab', level: 1 }])
    expect(quest(lab, ctx('kanto')).find(c => c.key === 'quest:research-lab')?.utility).toBe(0.85)
  })

  it('CR3: A7c applies to the training ground even while reinforcing', () => {
    let s = patch({ ...start(), turn: 6 }, 'johto', f => ({ ...f, badges: 3, resources: { ...f.resources, pokedollar: 100000 } }))
    const fresh = economy(s, ctx()).find(c => c.key === 'build:training-ground')!.utility
    s = withLog(s, [{ turn: 5, type: 'building-upgraded', faction: 'johto', building: 'training-ground', level: 1 }])
    expect(economy(s, ctx()).find(c => c.key === 'build:training-ground')!.utility).toBeLessThan(fresh)
  })

  it('while reinforcing (no battle for stallMonths) the training ground is the top economy pick', () => {
    const s = patch({ ...start(), turn: 6 }, 'johto', f => ({ ...f, badges: 3, resources: { ...f.resources, pokedollar: 100000 } }))
    const best = economy(s, ctx()).sort((a, b) => b.utility - a.utility)[0]!
    expect(best.key).toBe('build:training-ground')
  })
})

describe('AI-5 power', () => {
  it('at the roster cap: releases the weakest benched pokemon only for a clearly better guaranteed catch', () => {
    let s = start()
    const cap = pack.balance.roster.baseCap
    s = patch(s, 'johto', f => ({ ...f, pokemon: army('w', 'rattata', 5, cap), resources: { ...f.resources, pokeballs: 5 } }))
    // Encounters on an open node (the start node; R1 / Codex #4-1).
    const home = fac(s, 'johto').homeNodeId
    s = { ...s, encounters: [{ id: 'e1', faction: 'johto', nodeId: home, species: 'dratini', level: 20, guaranteed: true, gender: 'male' }, { id: 'e2', faction: 'johto', nodeId: home, species: 'pidgey', level: 5, guaranteed: false, gender: 'male' }] }
    const cap0 = power(s, ctx()).find(c => c.key === 'capture')!
    const after = cap0.run(s)!
    expect(fac(after, 'johto').pokemon.some(p => p.species === 'dratini')).toBe(true)
    expect(fac(after, 'johto').pokemon).toHaveLength(cap)
    expect(after.encounters.filter(e => e.faction === 'johto').map(e => e.id)).toEqual(['e2']) // pidgey left to expire
  })
})

describe('AI-6 league', () => {
  it('a squad on an open gym challenges it only above the threshold and never while gyms cool down; the league squad walks to a gym', () => {
    let s = patch(start(), 'johto', f => ({ ...f, pokemon: army('t', 'tyranitar', 70, 6) }))
    const gym = pack.leagues.johto!.gyms.find(g => g.unlockBadges === 0)!
    const home = fac(s, 'johto').homeNodeId
    s = patch(s, 'johto', f => ({ ...f, squads: [{ id: 'sq-a', nodeId: home, pokemonIds: f.pokemon.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }] }))
    expect(league(s, ctx()).some(c => c.key.startsWith('league-move:sq-a:'))).toBe(gym.nodeId !== home)
    s = patch(s, 'johto', f => ({ ...f, squads: [{ ...f.squads[0]!, nodeId: gym.nodeId }] }))
    expect(league(s, ctx()).some(c => c.key === `gym:${gym.id}:sq-a`)).toBe(true)
    const benched = withLog({ ...s, turn: 3 }, [2, 3].map(turn => ({ turn, type: 'league-challenge-failed' as const, faction: 'johto', stage: `gym:${gym.id}`, penalty: 0 })))
    expect(league(benched, ctx()).some(c => c.key.startsWith('gym:'))).toBe(false)
    const weak = patch(s, 'johto', f => ({ ...f, badges: 7, pokemon: army('r', 'rattata', 5, 6) }))
    expect(league(weak, ctx()).some(c => c.key.startsWith('gym:'))).toBe(false)
  })
})

describe('AI-7 military', () => {
  it('after the elite four: forms squads, marches and invades a weaker neighbour', () => {
    let s = patch(start(), 'johto', f => ({ ...f, pokemon: army('j', 'tyranitar', 80), league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] } }))
    for (let i = 0; i < 8 && !s.log.some(e => e.type === 'invasion' && e.faction === 'johto'); i++) s = advanceMonth(playAiTurn(s, pack, { league: false }), pack)
    expect(fac(s, 'johto').squads.length).toBeGreaterThan(0)
    expect(s.nodes.some(n => n.regionId !== 'johto' && n.owner === 'johto')).toBe(true)
  })

  it('CR1: the invasion prediction uses public scouting only — the defenders\' current HP does not change it', () => {
    let s = patch(start(), 'johto', f => ({ ...f, pokemon: army('j', 'tyranitar', 60), league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3], champion: true } }))
    const target = 'cherrygrove-city'
    s = { ...s, nodes: s.nodes.map(n => (n.id === target ? { ...n, owner: 'kanto' } : n)) }
    s = patch(s, 'kanto', f => ({ ...f, pokemon: [...f.pokemon, ...army('k', 'snorlax', 60, 6)], squads: [{ id: 'sq-k', nodeId: target, pokemonIds: Array.from({ length: 6 }, (_, i) => `k${i}`), movedTurn: null, challengedTurn: null, voyage: null }] }))
    s = patch(s, 'johto', f => ({ ...f, squads: [{ id: 'sq-j', nodeId: 'new-bark-town', pokemonIds: f.pokemon.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }] }))
    const pick = (st: GameState) => military(st, ctx()).filter(c => c.key.includes(':invade:')).map(c => [c.key, c.utility])
    const hurt = patch(s, 'kanto', f => ({ ...f, pokemon: f.pokemon.map(p => (p.id.startsWith('k') ? { ...p, hp: 1 } : p)) }))
    expect(pick(s).length).toBeGreaterThan(0)
    expect(pick(hurt)).toEqual(pick(s))
  })

  it('truce (integration): a strong AI squad next to another faction\'s node does not invade it while an uprising stands', () => {
    let s = patch(start(), 'johto', f => ({ ...f, pokemon: army('j', 'tyranitar', 90), league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3], champion: true } }))
    const target = 'cherrygrove-city'
    s = { ...s, nodes: s.nodes.map(n => (n.id === target ? { ...n, owner: 'kanto' } : n)) }
    s = patch(s, 'johto', f => ({ ...f, squads: [{ id: 'sq-j', nodeId: 'new-bark-town', pokemonIds: f.pokemon.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }] }))
    const quiet = playAiTurn(s, pack, { league: false })
    expect(quiet.log.some(e => e.type === 'invasion' && e.nodeId === target)).toBe(true)
    const truce = { ...s, nodes: s.nodes.map(n => (n.id === 'mahogany-town' ? { ...n, owner: null } : n)), rebellions: [{ id: 'u', kind: 'uprising' as const, group: 'wild', nodeId: 'mahogany-town', against: 'johto', units: [{ species: 'rattata', level: 5 }], legend: null, since: 0 }] }
    const after = playAiTurn(truce, pack, { league: false })
    expect(after.log.some(e => e.type === 'invasion' && e.nodeId === target)).toBe(false)
  })

  it('nothing to fight before the elite four (own region intact, no rebels): no candidates', () => {
    expect(military(start(), ctx())).toEqual([])
  })

  it('truce: during an uprising other factions\' nodes are no goal, the uprising is', () => {
    let s = start()
    expect(targetValue(s, fac(s, 'johto'), 'goldenrod-city', pack).value).toBe(0) // own node
    const enemy = 'cherrygrove-city'
    s = { ...s, nodes: s.nodes.map(n => (n.id === enemy ? { ...n, owner: 'kanto' } : n)) }
    expect(targetValue(s, fac(s, 'johto'), enemy, pack).value).toBeGreaterThan(0)
    s = { ...s, nodes: s.nodes.map(n => (n.id === 'violet-city' ? { ...n, owner: null } : n)), rebellions: [{ id: 'u', kind: 'uprising', group: 'wild', nodeId: 'violet-city', against: 'johto', units: [{ species: 'rattata', level: 5 }], legend: null, since: 0 }] }
    expect(targetValue(s, fac(s, 'johto'), enemy, pack).value).toBe(0)
    expect(targetValue(s, fac(s, 'johto'), 'violet-city', pack).value).toBeGreaterThan(0.7)
  })
})

describe('AI-8 quest', () => {
  it('a beatable boss with a squad on its node is challenged; too strong a boss is left alone', () => {
    let s = patch(start(), 'johto', f => ({ ...f, trainerId: 'ethan', quest: { id: 'silver-champion', step: 1, done: false, bossesDefeated: [], items: [], hideouts: [] }, league: { ...f.league, champion: true } }))
    const node = 'new-bark-town'
    const strongMons = army('m', 'mewtwo', 100, 1).concat(army('t', 'tyranitar', 100, 5))
    s = patch(s, 'johto', f => ({ ...f, pokemon: strongMons, squads: [{ id: 'sq-q', nodeId: node, pokemonIds: strongMons.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }] }))
    expect(quest(s, ctx()).some(c => c.key === 'quest:boss:red:sq-q')).toBe(true)
    const weakMons = army('r', 'rattata', 20, 6)
    const weak = patch(s, 'johto', f => ({ ...f, pokemon: weakMons, squads: [{ ...f.squads[0]!, pokemonIds: weakMons.map(p => p.id) }] }))
    expect(quest(weak, ctx()).some(c => c.key.startsWith('quest:'))).toBe(false)
  })
})

describe('whole games', () => {
  it('a full AI-only game ends and is deterministic', () => {
    const play = () => {
      let s: GameState = { ...start(), length: 24 }
      s = { ...s, factions: s.factions.map(f => ({ ...f, controller: 'ai' as const })) }
      while (s.status === 'playing') s = advanceMonth(playAiTurn(s, pack), pack)
      return s
    }
    const a = play()
    expect(a.status).toBe('ended')
    expect(a.result).not.toBeNull()
    expect(play()).toEqual(a)
  }, 60_000)

  it('smoke: a player who does nothing is attacked by a strong AI neighbour', () => {
    let s = patch(start(), 'johto', f => ({ ...f, pokemon: army('j', 'tyranitar', 70, 20), league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3], champion: true } }))
    // Kanto is gone and its land is Johto's: Hoenn, the passive player, is the only front left
    // (a living Kanto now defends and retakes its nodes, D2, and keeps Johto busy).
    s = { ...patch(s, 'kanto', f => ({ ...f, defeated: true, squads: [] })), nodes: s.nodes.map(n => (n.owner === 'kanto' ? { ...n, owner: 'johto' } : n)) }
    for (let i = 0; i < 12 && !s.log.some(e => e.type === 'invasion' && e.defender === 'hoenn'); i++) s = advanceMonth(playAiTurn(s, pack), pack)
    expect(s.log.some(e => e.type === 'invasion' && e.faction !== 'hoenn' && e.defender === 'hoenn')).toBe(true)
  }, 60_000)
})

describe('D2 AI defence (SPEC-delta-playtest3)', () => {
  const sq = (id: string, nodeId: string, ids: string[]) => ({ id, nodeId, pokemonIds: ids, movedTurn: null, challengedTurn: null, voyage: null })
  /** Kanto (past the elite four) has a squad next to Johto's capital; Johto has a free squad at home. */
  const setup = (kantoE4 = true): GameState => {
    let s = patch(start(), 'kanto', f => ({ ...f, pokemon: army('k', 'machamp', 40, 6), squads: [sq('qk', 'ecruteak-city', army('k', 'machamp', 40, 6).map(p => p.id))], league: { ...f.league, eliteFourCleared: kantoE4, eliteFourBeaten: kantoE4 ? [0, 1, 2, 3] : [] } }))
    s = { ...s, nodes: s.nodes.map(n => (n.id === 'ecruteak-city' ? { ...n, owner: 'kanto' } : n)) }
    // The first squad is the league squad (gyms still open); the second one is free to defend.
    const mons = army('j', 'tyranitar', 50, 12)
    return patch(s, 'johto', f => ({ ...f, pokemon: mons, squads: [sq('ql', 'violet-city', mons.slice(0, 6).map(p => p.id)), sq('qj', 'new-bark-town', mons.slice(6).map(p => p.id))] }))
  }

  it('an own node next to an enemy squad that may invade it is threatened, the capital first', () => {
    const s = setup()
    const t = threatened(s, fac(s, 'johto'), pack)
    expect(t[0]).toBe(pack.capitals.johto)
    expect(t).toContain('olivine-city')
    // Before its elite four, Kanto cannot invade Johto: no threat.
    expect(threatened(setup(false), fac(setup(false), 'johto'), pack)).toEqual([])
  })

  it('a free squad walks to the threatened capital (urgent); retaking an own-region node is defence', () => {
    const s = setup()
    const c = military(s, ctx()).find(x => x.key.startsWith(`defend:${pack.capitals.johto}:`))!
    expect(c).toBeDefined()
    expect(c.urgent).toBe(true)
    expect(defensiveTarget(s, fac(s, 'johto'), 'ecruteak-city', pack)).toBe(true)
    expect(defensiveTarget(s, fac(s, 'johto'), 'pallet-town', pack)).toBe(false)
  })

  it('urgent candidates ignore the domain cap', () => {
    const mk = (key: string, urgent: boolean): Candidate => ({ domain: 'military', key, utility: 0.9, urgent, run: st => ({ ...st, log: [...st.log, { turn: st.turn, type: 'turn-ended' }] }) })
    const gen = (urgent: boolean) => ({ economy: () => [], power: () => [], league: () => [], quest: () => [], military: () => Array.from({ length: 8 }, (_, i) => mk(`m${i}`, urgent)) })
    const A = pack.balance.ai
    const cap = Math.max(1, Math.floor(A.maxDomainShare * A.actionsPerMonth))
    expect(planMonth(start(), ctx(), gen(false)).trace.length).toBe(cap)
    expect(planMonth(start(), ctx(), gen(true)).trace.length).toBe(A.actionsPerMonth)
    // Codex #6-3: a refused urgent candidate does not open the cap to ordinary ones.
    const mixed = { ...gen(false), military: () => [{ ...mk('u', true), utility: 0.99, run: () => null }, ...Array.from({ length: 8 }, (_, i) => mk(`m${i}`, false))] }
    expect(planMonth(start(), ctx(), mixed).trace.length).toBe(cap)
  })
})
