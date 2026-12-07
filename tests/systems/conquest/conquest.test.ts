import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { Command, DeployOrder, GameState, PokemonInstance } from '../../../src/core/types.ts'
import { recommendFormation } from '../../../src/systems/battle/deploy.ts'
import { speciesProfile } from '../../../src/systems/battle/formation.ts'
import { defendersAt, defenseFactor, invadeWithLog } from '../../../src/systems/conquest/invade.ts'
import { seaTravelTurns, squadCap } from '../../../src/systems/conquest/squads.ts'
import { checkVictory, scoreOf } from '../../../src/systems/conquest/victory.ts'
import { makePokemon, recordDex } from '../../../src/systems/roster/pokemon.ts'
import { advanceMonth, commandBlocker, issueCommand, newGame } from '../../../src/systems/index.ts'
import { loadGame } from '../../../src/systems/save.ts'
import { adjacentNodes } from '../../../src/systems/league/army.ts'

const pack = parseContentPack(readContentDir('content'))
const C = pack.balance.conquest
/** A new game without the default squads (R4), so these tests build their own squads from scratch. */
const fresh = (): GameState => {
  const s = newGame({ seed: 21, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
  return { ...s, factions: s.factions.map(f => ({ ...f, squads: [], nextSquadId: 1 })) }
}
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const johto = (s: GameState) => s.factions.find(f => f.id === 'johto')!
const owner = (s: GameState, n: string) => s.nodes.find(x => x.id === n)!.owner
const reason = (s: GameState, cmd: Command) => commandBlocker(s, cmd, pack)
const army = (level: number, n = 6, species = 'machamp'): PokemonInstance[] => Array.from({ length: n }, (_, i) => makePokemon(`k${i}`, species, level, pack))

/** Kanto with a strong roster; optionally past the elite four. */
function strong(opts: { e4?: boolean; champion?: boolean; level?: number } = {}): GameState {
  const s = fresh()
  return {
    ...s,
    factions: s.factions.map(f => (f.id === 'kanto'
      ? recordDex({ ...f, pokemon: army(opts.level ?? 90), league: { ...f.league, eliteFourCleared: !!opts.e4 || !!opts.champion, eliteFourBeaten: opts.e4 || opts.champion ? [0, 1, 2, 3] : [], champion: !!opts.champion } }, ['machamp'])
      : f)),
  }
}
const orders = (s: GameState, ids: string[]): DeployOrder[] =>
  recommendFormation(ids.map(id => ({ pokemonId: id, species: kanto(s).pokemon.find(p => p.id === id)!.species })), 'attacker', 'war', pack)
const ids = (n = 6) => Array.from({ length: n }, (_, i) => `k${i}`)

function withSquadAt(s0: GameState, node: string, members = ids()): GameState {
  let s = issueCommand(s0, { type: 'form-squad', faction: 'kanto', pokemonIds: members }, pack)
  const sq = kanto(s).squads.at(-1)!
  s = { ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, squads: f.squads.map(x => (x.id === sq.id ? { ...x, nodeId: node } : x)) } : f)) }
  return s
}
const squadId = (s: GameState) => kanto(s).squads.at(-1)!.id

describe('C1 squads', () => {
  it('cap: 2 by default, 3 after the elite four, 4 as champion', () => {
    expect(squadCap(kanto(fresh()), pack)).toBe(C.squadCap.base)
    expect(squadCap(kanto(strong({ e4: true })), pack)).toBe(C.squadCap.eliteFour)
    expect(squadCap(kanto(strong({ champion: true })), pack)).toBe(C.squadCap.champion)
    let s = strong()
    s = issueCommand(s, { type: 'form-squad', faction: 'kanto', pokemonIds: ['k0'] }, pack)
    s = issueCommand(s, { type: 'form-squad', faction: 'kanto', pokemonIds: ['k1'] }, pack)
    expect(reason(s, { type: 'form-squad', faction: 'kanto', pokemonIds: ['k2'] })).toMatch(/squad limit 2/)
  })

  it('forms at the home node with up to 10 own pokemon, each in one squad only', () => {
    let s = strong()
    expect(reason(s, { type: 'form-squad', faction: 'kanto', pokemonIds: [] })).toMatch(/at least one/)
    expect(reason(s, { type: 'form-squad', faction: 'kanto', pokemonIds: ['nope'] })).toMatch(/unknown pokemon/)
    s = { ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, pokemon: army(30, 11) } : f)) }
    expect(reason(s, { type: 'form-squad', faction: 'kanto', pokemonIds: ids(11) })).toMatch(/at most 10/)
    s = issueCommand(s, { type: 'form-squad', faction: 'kanto', pokemonIds: ['k0', 'k1'] }, pack)
    expect(kanto(s).squads[0]).toMatchObject({ id: 'sq-kanto-1', nodeId: kanto(s).homeNodeId, pokemonIds: ['k0', 'k1'] })
    expect(reason(s, { type: 'form-squad', faction: 'kanto', pokemonIds: ['k1'] })).toMatch(/another squad/)
    s = issueCommand(s, { type: 'set-squad', faction: 'kanto', squadId: 'sq-kanto-1', pokemonIds: ['k2'] }, pack)
    expect(kanto(s).squads[0]!.pokemonIds).toEqual(['k2'])
    s = issueCommand(s, { type: 'release-pokemon', faction: 'kanto', pokemonId: 'k2' }, pack)
    expect(kanto(s).squads).toEqual([]) // emptied by release → broken up
  })

  it('moves one node a month inside own territory', () => {
    let s = withSquadAt(strong(), 'pallet-town')
    const id = squadId(s)
    expect(reason(s, { type: 'move-squad', faction: 'kanto', squadId: id, to: 'saffron-city' })).toMatch(/not adjacent/)
    s = issueCommand(s, { type: 'move-squad', faction: 'kanto', squadId: id, to: 'viridian-city' }, pack)
    expect(kanto(s).squads[0]!.nodeId).toBe('viridian-city')
    expect(reason(s, { type: 'move-squad', faction: 'kanto', squadId: id, to: 'pewter-city' })).toMatch(/already acted/)
    s = advanceMonth(s, pack)
    expect(reason(s, { type: 'move-squad', faction: 'kanto', squadId: id, to: 'new-bark-town' })).toMatch(/own territory/)
  })

  it('sails between regions port to port; Hoenn voyages are one month shorter', () => {
    expect(seaTravelTurns('kanto', pack)).toBe(C.seaTravelTurns)
    expect(seaTravelTurns('hoenn', pack)).toBe(C.seaTravelTurns - 1)
    // Own the far port so this is a plain move.
    let s = withSquadAt(strong(), 'vermilion-city')
    s = { ...s, nodes: s.nodes.map(n => (n.id === 'olivine-city' ? { ...n, owner: 'kanto' } : n)) }
    s = issueCommand(s, { type: 'move-squad', faction: 'kanto', squadId: squadId(s), to: 'olivine-city' }, pack)
    expect(kanto(s).squads[0]!.voyage).toMatchObject({ to: 'olivine-city', arriveTurn: s.turn + C.seaTravelTurns - 1 })
    for (let i = 0; i < C.seaTravelTurns - 1; i++) s = advanceMonth(s, pack)
    expect(kanto(s).squads[0]!.voyage).not.toBeNull()
    s = advanceMonth(s, pack)
    expect(kanto(s).squads[0]).toMatchObject({ nodeId: 'olivine-city', voyage: null })
  })
})

describe('C5 / A4 recommended formation', () => {
  // Mid row roles follow balance.battle.formationRoles.
  const g = pack.balance.battle.grids.war!
  const col = (x: number) => x // attacker: 0 = back edge

  it('chosen roles pin rows: rear at the back, hold in the middle, assault at the front (mirrored for the defender)', () => {
    const members = [{ pokemonId: 'a', species: 'machamp' }, { pokemonId: 'b', species: 'alakazam' }, { pokemonId: 'c', species: 'snorlax' }]
    const roles = { a: 'assault', b: 'rear', c: 'hold' } as const
    const att = recommendFormation(members, 'attacker', 'war', pack, roles)
    expect(att.map(o => o.cell.x)).toEqual([g.deployColumns - 1, 0, 1])
    const def = recommendFormation(members, 'defender', 'war', pack, roles)
    expect(def.map(o => o.cell.x)).toEqual([g.width - g.deployColumns, g.width - 1, g.width - 2])
  })

  it('A4: sturdy melee in front (two or more), ranged dealers at the back, the rest in the middle', () => {
    const members = ['snorlax', 'machamp', 'alakazam', 'gengar', 'jolteon', 'scyther', 'golem', 'starmie', 'arcanine'].map((species, i) => ({ pokemonId: `p${i}`, species }))
    const out = recommendFormation(members, 'attacker', 'war', pack)
    const row = (sp: string) => { const o = out[members.findIndex(m => m.species === sp)]!; return [col(o.cell.x), o.role] }
    const front = out.filter(o => o.cell.x === g.deployColumns - 1)
    expect(front.length).toBeGreaterThanOrEqual(2)
    expect(front.every(o => o.role === 'assault')).toBe(true)
    expect(row('snorlax')).toEqual([2, 'assault'])
    expect(row('alakazam')).toEqual([0, 'rear'])
    expect(out.filter(o => o.cell.x === 0).every(o => o.role === 'rear')).toBe(true)
    // Mid: melee skirmishers charge (assault), ranged support holds (head decision, formationRoles).
    for (const o of out.filter(o => o.cell.x === 1)) expect(o.role).toBe(speciesProfile(members.find(m => m.pokemonId === o.pokemonId)!.species, pack).ranged ? 'hold' : 'assault')
  })

  it('all-ranged team: the two sturdiest still hold the front; every cell unique; deterministic', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ pokemonId: `r${i}`, species: i % 2 ? 'alakazam' : 'starmie' }))
    const out = recommendFormation(many, 'attacker', 'war', pack)
    expect(new Set(out.map(o => `${o.cell.x},${o.cell.y}`)).size).toBe(10)
    expect(out.filter(o => o.cell.x === g.deployColumns - 1).length).toBeGreaterThanOrEqual(2)
    expect(recommendFormation(many, 'attacker', 'war', pack)).toEqual(out)
  })

  it('a full column spills to the next one', () => {
    const tanks = Array.from({ length: 10 }, (_, i) => ({ pokemonId: `t${i}`, species: 'snorlax' }))
    const out = recommendFormation(tanks, 'attacker', 'war', pack, Object.fromEntries(tanks.map(t => [t.pokemonId, 'assault' as const])))
    expect(out.filter(o => o.cell.x === g.deployColumns - 1)).toHaveLength(g.height)
    expect(new Set(out.map(o => `${o.cell.x},${o.cell.y}`)).size).toBe(10)
  })
})

describe('C2 invasions', () => {
  it('another region needs the elite four; retaking own-region nodes does not', () => {
    const s = withSquadAt(strong(), 'viridian-city')
    const cmd: Command = { type: 'invade', faction: 'kanto', squadId: squadId(s), target: 'new-bark-town', tactic: 'aggressive', units: orders(s, ids()) }
    expect(reason(s, cmd)).toMatch(/elite four/)
    const e4 = withSquadAt(strong({ e4: true }), 'viridian-city')
    expect(reason(e4, { ...cmd, squadId: squadId(e4) })).toBeNull()
    const lost = { ...s, nodes: s.nodes.map(n => (n.id === 'pewter-city' ? { ...n, owner: 'johto' } : n)) }
    expect(reason(lost, { ...cmd, target: 'pewter-city' })).toBeNull()
  })

  it('garrison: encounter-table species at the owner top-6 level × ratio, known before the battle', () => {
    const s = strong({ e4: true })
    const d = defendersAt(s, 'new-bark-town', pack)
    expect(d.faction).toBe('johto')
    expect(d.stationed).toEqual([])
    expect(d.garrison).toHaveLength(C.garrison.size)
    const table = new Set(pack.encounters['new-bark-town']!.map(e => e.species))
    for (const m of d.garrison) expect(table.has(m.species)).toBe(true)
    const top = johto(s).pokemon.map(p => p.level).sort((a, b) => b - a).slice(0, 6)
    expect(d.garrison[0]!.level).toBe(Math.round((top.reduce((a, b) => a + b, 0) / top.length) * C.garrison.levelRatio))
    expect(defendersAt(s, 'new-bark-town', pack)).toEqual(d)
    expect(defendersAt(s, 'goldenrod-city', pack).garrison).toHaveLength(C.garrison.capitalSize)
  })

  it('stationed squads defend instead of a garrison', () => {
    let s = strong({ e4: true })
    const mons = [makePokemon('j0', 'typhlosion', 40, pack), makePokemon('j1', 'ampharos', 40, pack)]
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: mons, squads: [{ id: 'sq-johto-1', nodeId: 'new-bark-town', pokemonIds: ['j0', 'j1'], movedTurn: null, challengedTurn: null, voyage: null }] } : f)) }
    const d = defendersAt(s, 'new-bark-town', pack)
    expect(d.garrison).toEqual([])
    expect(d.stationed.map(o => o.pokemonId).sort()).toEqual(['j0', 'j1'])
    expect(d.stationed.every(o => o.cell.x >= pack.balance.battle.grids.war!.width - pack.balance.battle.grids.war!.deployColumns)).toBe(true)
  })

  it('defense building at the home node and the Hoenn port trait reduce damage taken', () => {
    let s = strong()
    expect(defenseFactor(s, 'goldenrod-city', pack)).toBe(1)
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, buildings: { defense: 3 } } : f)) }
    expect(defenseFactor(s, johto(s).homeNodeId, pack)).toBeCloseTo(1 - pack.balance.buildings.defense!.effect[2]!)
    expect(defenseFactor(s, 'slateport-city', pack)).toBeCloseTo(1 - pack.balance.regions.hoenn!.portDefenseBonus!)
    expect(defenseFactor(s, 'mauville-city', pack)).toBe(1)
  })

  it('a won invasion takes the node, moves the squad in and breaks up defending squads; the log is replayable', () => {
    let s = withSquadAt(strong({ e4: true, level: 95 }), 'viridian-city')
    const id = squadId(s)
    const j = [makePokemon('j0', 'pidgey', 5, pack)]
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: [...f.pokemon, ...j], squads: [{ id: 'sq-johto-1', nodeId: 'new-bark-town', pokemonIds: ['j0'], movedTurn: null, challengedTurn: null, voyage: null }] } : f)) }
    const out = invadeWithLog(s, { type: 'invade', faction: 'kanto', squadId: id, target: 'new-bark-town', tactic: 'aggressive', units: orders(s, ids()) }, pack)
    expect(out.log?.result.winner).toBe('attacker')
    const t = out.state
    expect(owner(t, 'new-bark-town')).toBe('kanto')
    expect(kanto(t).squads[0]).toMatchObject({ nodeId: 'new-bark-town', movedTurn: t.turn })
    expect(johto(t).squads).toEqual([])
    expect(t.log.filter(e => e.type === 'invasion' || e.type === 'node-captured').map(e => e.type)).toEqual(['invasion', 'node-captured'])
    expect(t.log.find(e => e.type === 'invasion')).toMatchObject({ won: true, champion: false, garrison: false, defender: 'johto' })
  })

  it('a lost invasion keeps the node and the squad where it was', () => {
    let s = withSquadAt(strong({ e4: true, level: 3 }), 'viridian-city', ['k0'])
    s = { ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, pokemon: [makePokemon('k0', 'caterpie', 2, pack)] } : f)) }
    const out = invadeWithLog(s, { type: 'invade', faction: 'kanto', squadId: squadId(s), target: 'new-bark-town', tactic: 'aggressive', units: orders(s, ['k0']) }, pack)
    expect(out.log?.result.winner).toBe('defender')
    expect(owner(out.state, 'new-bark-town')).toBe('johto')
    expect(kanto(out.state).squads[0]!.nodeId).toBe('viridian-city')
  })

  it('sea invasion: the battle happens when the voyage lands, with the orders given at departure', () => {
    let s = withSquadAt(strong({ e4: true, level: 95 }), 'vermilion-city')
    s = issueCommand(s, { type: 'invade', faction: 'kanto', squadId: squadId(s), target: 'olivine-city', tactic: 'aggressive', units: orders(s, ids()) }, pack)
    expect(owner(s, 'olivine-city')).toBe('johto')
    expect(kanto(s).squads[0]!.voyage?.to).toBe('olivine-city')
    for (let i = 0; i < C.seaTravelTurns; i++) s = advanceMonth(s, pack)
    expect(owner(s, 'olivine-city')).toBe('kanto')
    expect(kanto(s).squads[0]).toMatchObject({ nodeId: 'olivine-city', voyage: null })
  })

  it('is deterministic and survives a save round trip', () => {
    const run = () => {
      const s = withSquadAt(strong({ e4: true, level: 60 }), 'viridian-city')
      return issueCommand(s, { type: 'invade', faction: 'kanto', squadId: squadId(s), target: 'new-bark-town', tactic: 'aggressive', units: orders(s, ids()) }, pack)
    }
    expect(run()).toEqual(run())
    expect(loadGame(serialize(run()), pack)).toEqual(run())
  })
})

describe('C3 victory and defeat', () => {
  const take = (s: GameState, node: string, by: string): GameState => ({ ...s, nodes: s.nodes.map(n => (n.id === node ? { ...n, owner: by } : n)) })

  it('a lost capital starts a countdown; retaking it in time cancels it', () => {
    let s = checkVictory(take(fresh(), 'saffron-city', 'johto'), pack)
    expect(kanto(s).capitalLostTurn).toBe(s.turn)
    expect(s.log.at(-1)).toMatchObject({ type: 'capital-lost', faction: 'kanto', deadline: s.turn + C.capitalRecoveryTurns })
    s = checkVictory(take(s, 'saffron-city', 'kanto'), pack)
    expect(kanto(s).capitalLostTurn).toBeNull()
    expect(s.log.at(-1)).toMatchObject({ type: 'capital-recovered', faction: 'kanto' })
  })

  it('not retaken within the limit: the player loses and the game ends', () => {
    let s = take(fresh(), 'saffron-city', 'johto')
    for (let i = 0; i <= C.capitalRecoveryTurns && s.status === 'playing'; i++) s = advanceMonth(s, pack)
    expect(s.status).toBe('ended')
    expect(s.result).toMatchObject({ reason: 'defeat', winner: null })
    expect(kanto(s).defeated).toBe(true)
    expect(s.log.some(e => e.type === 'game-ended' && e.reason === 'defeat')).toBe(true)
  })

  it('a defeated AI faction stays out and issues no commands', () => {
    let s = take(fresh(), 'goldenrod-city', 'kanto')
    for (let i = 0; i <= C.capitalRecoveryTurns; i++) s = advanceMonth(s, pack)
    expect(johto(s).defeated).toBe(true)
    expect(s.status).toBe('playing')
    expect(reason(s, { type: 'pass', faction: 'johto' })).toMatch(/defeated/)
  })

  it('playtest-2 C: the capital holder absorbs every node of the fallen faction; forces there stay', () => {
    let s = take(fresh(), 'goldenrod-city', 'kanto')
    const johtoNodes = s.nodes.filter(n => n.owner === 'johto').map(n => n.id)
    const rebelNode = johtoNodes.find(n => n !== 'goldenrod-city')!
    const hideoutNode = johtoNodes.filter(n => n !== 'goldenrod-city' && n !== rebelNode)[0]!
    // Rebels hold their node (no owner); a hideout keeps its owner (Codex #5-1 repro).
    s = { ...s, nodes: s.nodes.map(n => (n.id === rebelNode ? { ...n, owner: null } : n)), rebellions: [
      { id: 'r1', kind: 'rebels', group: 'team-rocket', nodeId: rebelNode, against: 'johto', units: [{ species: 'rattata', level: 10 }], legend: null, since: 0 },
      { id: 'h1', kind: 'hideout', group: 'team-rocket', nodeId: hideoutNode, against: 'johto', units: [{ species: 'rattata', level: 10 }], legend: null, since: 0 },
    ] }
    for (let i = 0; i <= C.capitalRecoveryTurns && !johto(s).defeated; i++) s = checkVictory({ ...s, turn: s.turn + 1 }, pack)
    expect(johto(s).defeated).toBe(true)
    for (const n of johtoNodes.filter(n => n !== rebelNode)) expect(owner(s, n)).toBe('kanto')
    expect(owner(s, rebelNode)).toBeNull()
    expect(s.nodes.some(n => n.owner === 'johto')).toBe(false)
    expect(s.rebellions.find(r => r.id === 'r1')).toMatchObject({ nodeId: rebelNode, against: 'kanto', units: [{ species: 'rattata', level: 10 }] })
    expect(s.rebellions.find(r => r.id === 'h1')).toMatchObject({ nodeId: hideoutNode, against: 'kanto' })
    // The new owner can storm the inherited hideout (no "already ours").
    const near = adjacentNodes(hideoutNode, pack).find(n => owner(s, n) === 'kanto' && !s.rebellions.some(r => r.nodeId === n))!
    const t = withSquadAt({ ...s, factions: s.factions.map(f => (f.id === 'kanto' ? recordDex({ ...f, pokemon: [...f.pokemon, ...army(90)] }, ['machamp']) : f)) }, near)
    expect(reason(t, { type: 'invade', faction: 'kanto', squadId: kanto(t).squads.at(-1)!.id, target: hideoutNode, tactic: 'aggressive', units: orders(t, ids()) })).toBeNull()
    expect(() => loadGame(serialize(s), pack)).not.toThrow()
    expect(kanto(s).stability.johto).toBeDefined()
    expect(s.log.find(e => e.type === 'region-absorbed')).toMatchObject({ faction: 'kanto', from: 'johto' })
  })

  it('playtest-2 C: a stability entry for a region new to the absorber starts at the occupied value', () => {
    let s = take(fresh(), 'goldenrod-city', 'kanto')
    // Johto also holds a Hoenn node; Kanto has never held one.
    s = take(s, 'mauville-city', 'johto')
    for (let i = 0; i <= C.capitalRecoveryTurns && !johto(s).defeated; i++) s = checkVictory({ ...s, turn: s.turn + 1 }, pack)
    expect(owner(s, 'mauville-city')).toBe('kanto')
    expect(kanto(s).stability.hoenn).toBe(pack.balance.unrest.occupiedStart)
  })

  it('conquest: holding every other capital wins at once', () => {
    // Phase 14: four regions — Sinnoh's capital too.
    const s = advanceMonth(take(take(take(fresh(), 'goldenrod-city', 'kanto'), 'mauville-city', 'kanto'), 'jubilife-city', 'kanto'), pack)
    expect(s.status).toBe('ended')
    expect(s.result).toMatchObject({ reason: 'conquest', winner: 'kanto' })
  })

  it('deadline: the highest score wins (nodes × 10 + 도감 + badges × 5 + average stability)', () => {
    let s: GameState = { ...take(fresh(), 'viridian-city', 'johto'), length: 24 }
    s = { ...s, turn: 23 }
    const stab = Object.values(johto(s).stability)
    const expected = s.nodes.filter(n => n.owner === 'johto').length * 10 + johto(s).dex.length + johto(s).badges * 5 + Math.round(stab.reduce((a, b) => a + b, 0) / stab.length)
    expect(scoreOf(s, 'johto', pack)).toBe(expected)
    s = advanceMonth(s, pack)
    expect(s.status).toBe('ended')
    expect(s.result?.reason).toBe('score')
    const best = Math.max(...Object.values(s.result!.scores))
    expect(s.result!.scores[s.result!.winner!]).toBe(best)
  })
})
