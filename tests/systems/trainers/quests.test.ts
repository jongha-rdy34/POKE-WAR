import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { DeployOrder, Faction, GameState } from '../../../src/core/types.ts'
import { makePokemon, recordDex } from '../../../src/systems/roster/pokemon.ts'
import { advanceQuests, availableBosses, bossNode, challengeBossWithLogs, claimChampionLegend } from '../../../src/systems/trainers/quests.ts'
import { advanceMonth, commandBlocker, issueCommand, newGame } from '../../../src/systems/index.ts'
import { recommendFormation } from '../../../src/systems/battle/deploy.ts'
import { adjacentNodes } from '../../../src/systems/league/army.ts'
import { checkRebels } from '../../../src/systems/unrest/rebels.ts'
import { checkUprisings } from '../../../src/systems/unrest/uprising.ts'
import { loadGame } from '../../../src/systems/save.ts'

const pack = parseContentPack(readContentDir('content'))
type Start = { region: string; trainer: string; starter?: string }
const START: Record<string, Start> = {
  red: { region: 'kanto', trainer: 'red', starter: 'charmander' },
  giovanni: { region: 'kanto', trainer: 'giovanni' },
  ethan: { region: 'johto', trainer: 'ethan', starter: 'cyndaquil' },
  silver: { region: 'johto', trainer: 'silver' },
  brendan: { region: 'hoenn', trainer: 'brendan', starter: 'mudkip' },
  maxie: { region: 'hoenn', trainer: 'maxie' },
  archie: { region: 'hoenn', trainer: 'archie' },
}
function game(t: keyof typeof START): GameState {
  const o = START[t]!
  return newGame({ seed: 17, playerRegion: o.region, playerTrainer: o.trainer, gender: 'male', length: 36, ...(o.starter ? { starterChoice: o.starter } : {}) }, pack)
}
const me = (s: GameState) => s.factions.find(f => f.controller === 'player')!
const patchMe = (s: GameState, fn: (f: Faction) => Faction): GameState => ({ ...s, factions: s.factions.map(f => (f.controller === 'player' ? fn(f) : f)) })
/** Strong team, optionally league flags. */
function strong(s: GameState, league: Partial<Faction['league']> = {}): GameState {
  const mons = Array.from({ length: 6 }, (_, i) => makePokemon(`s${i}`, 'tyranitar', 100, pack))
  return patchMe(s, f => recordDex({ ...f, pokemon: [...f.pokemon, ...mons], league: { ...f.league, ...league } }, ['tyranitar']))
}
const team = (s: GameState): DeployOrder[] => me(s).pokemon.filter(p => p.species === 'tyranitar').map((p, i) => ({ pokemonId: p.id, role: 'assault' as const, cell: { x: 0, y: i } }))
/** Beats every available boss (army moved onto the boss node; a new month between fights). */
function beatBosses(s0: GameState): GameState {
  let s = s0
  for (let guard = 0; guard < 5; guard++) {
    const open = availableBosses(s, me(s).id, pack)
    if (!open.length) break
    const { boss, nodeId } = open[0]!
    s = patchMe({ ...s, turn: s.turn + 1 }, f => ({ ...f, squads: [{ id: 'sq-b', nodeId, pokemonIds: f.pokemon.map(p => p.id).slice(0, 10), movedTurn: null, challengedTurn: null, voyage: null }] }))
    const cmd = { type: 'challenge-boss' as const, faction: me(s).id, bossId: boss.id, squadId: 'sq-b', tactic: 'aggressive' as const, units: team(s) }
    expect(commandBlocker(s, cmd, pack)).toBeNull()
    const r = challengeBossWithLogs(s, cmd, pack)
    expect(r.logs[0]!.result.winner).toBe('attacker')
    s = r.state
  }
  return s
}
const completed = (s: GameState) => s.log.find(e => e.type === 'quest-completed')
/** A strong squad next to `node` invades it (fresh month each time). */
function storm(s0: GameState, node: string): GameState {
  const from = adjacentNodes(node, pack).find(n => s0.nodes.find(x => x.id === n)?.owner === me(s0).id && !s0.rebellions.some(r => r.nodeId === n))!
  const ids = me(s0).pokemon.filter(p => p.species === 'tyranitar').map(p => p.id)
  let s = patchMe({ ...s0, turn: s0.turn }, f => ({ ...f, squads: [{ id: 'sq-x', nodeId: from, pokemonIds: ids, movedTurn: null, challengedTurn: null, voyage: null }], nextSquadId: Math.max(f.nextSquadId, 2) }))
  const units = recommendFormation(ids.map(id => ({ pokemonId: id, species: 'tyranitar' })), 'attacker', 'war', pack)
  const cmd = { type: 'invade' as const, faction: me(s).id, squadId: 'sq-x', target: node, tactic: 'aggressive' as const, units }
  expect(commandBlocker(s, cmd, pack)).toBeNull()
  s = issueCommand(s, cmd, pack)
  // Codex I1: the winning squad survives storming its own hideout.
  expect(me(s).squads.find(q => q.id === 'sq-x')?.nodeId).toBe(node)
  return patchMe(s, f => ({ ...f, squads: [] }))
}

describe('quests (R-3): every trainer has its quest at the start', () => {
  it.each(Object.keys(START))('%s', t => {
    const q = me(game(t as keyof typeof START)).quest
    expect(q).toMatchObject({ step: 0, done: false })
    expect(pack.quests.find(x => x.id === q!.id)!.trainer).toBe(t)
  })
})

describe('the seven quest paths', () => {
  it('Red: rocket hideouts at month 6 (Saffron, Celadon) → storm both → elite four → Giovanni → Mewtwo', () => {
    let s = strong(game('red'))
    s = advanceQuests({ ...s, turn: 4 }, pack)
    expect(s.rebellions).toEqual([])
    s = advanceQuests({ ...s, turn: 5 }, pack)
    const hideouts = s.rebellions.filter(r => r.kind === 'hideout')
    expect(hideouts.map(r => r.nodeId).sort()).toEqual(['celadon-city', 'saffron-city'])
    expect(s.nodes.find(n => n.id === 'saffron-city')!.owner).toBe('kanto') // the capital is not lost
    expect(me(s).quest!.hideouts.map(h => h.state)).toEqual(['active', 'active'])
    for (const h of hideouts) s = storm(s, h.nodeId)
    expect(me(s).quest!.hideouts.map(h => h.state)).toEqual(['cleared', 'cleared'])
    s = advanceQuests(s, pack)
    expect(me(s).quest!.step).toBe(1) // waiting for the elite four
    s = advanceQuests(patchMe(s, f => ({ ...f, league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] } })), pack)
    expect(availableBosses(s, 'kanto', pack).map(b => b.boss.id)).toEqual(['giovanni'])
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'mewtwo', substitute: false })
    expect(s.legends.mewtwo).toBe('kanto')
    expect(me(s).pokemon.find(p => p.species === 'mewtwo')!.level).toBe(pack.balance.quests.questRewardLevel) // playtest-5 R1: Lv70
    expect(loadGame(serialize(s), pack)).toEqual(s)
  })

  it('Giovanni: research lab Lv3 → champion → Mewtwo', () => {
    let s = patchMe(game('giovanni'), f => ({ ...f, buildings: { ...f.buildings, 'research-lab': 3 } }))
    s = advanceQuests(s, pack)
    expect(me(s).quest!.step).toBe(1)
    s = advanceQuests(patchMe(s, f => ({ ...f, league: { ...f.league, champion: true, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] } })), pack)
    expect(completed(s)).toMatchObject({ reward: 'mewtwo' })
  })

  it('Ethan: champion → special boss Red (New Bark Town) → Ho-Oh', () => {
    let s = advanceQuests(strong(game('ethan'), { champion: true, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] }), pack)
    const red = availableBosses(s, 'johto', pack)
    expect(red.map(b => [b.boss.id, b.nodeId])).toEqual([['red', 'new-bark-town']])
    expect(s.log.some(e => e.type === 'boss-appeared' && e.boss === 'red')).toBe(true)
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'ho-oh' })
  })

  it('Silver: champion → special boss Giovanni (Viridian, reachable from New Bark Town) → Lugia', () => {
    let s = advanceQuests(strong(game('silver'), { champion: true, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] }), pack)
    expect(availableBosses(s, 'johto', pack)[0]!.nodeId).toBe('viridian-city')
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'lugia' })
  })

  it('Brendan: one elite four member beaten → Maxie and Archie appear in Hoenn → beat both → Rayquaza', () => {
    let s = advanceQuests(strong(game('brendan'), { eliteFourBeaten: [0] }), pack)
    const bosses = availableBosses(s, 'hoenn', pack)
    expect(bosses.map(b => b.boss.id).sort()).toEqual(['archie', 'maxie'])
    for (const b of bosses) expect(pack.nodeIndex[b.nodeId]!.regionId).toBe('hoenn')
    expect(bossNode(s, bosses[0]!.boss, 'hoenn', pack)).toBe(bosses[0]!.nodeId) // stable
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'rayquaza' })
  })

  it('Maxie: elite four member → Archie drops the red orb → research lab Lv3 → offered → Groudon, tension +20', () => {
    let s = advanceQuests(strong(game('maxie'), { eliteFourBeaten: [0] }), pack)
    s = beatBosses(s)
    expect(s.log.some(e => e.type === 'boss-defeated' && e.item === 'red-orb')).toBe(true)
    expect(me(s).quest!.items).toEqual(['red-orb'])
    expect(completed(s)).toBeUndefined() // research lab missing
    const before = s.tension.value
    s = advanceQuests(patchMe(s, f => ({ ...f, buildings: { ...f.buildings, 'research-lab': 3 } })), pack)
    expect(completed(s)).toMatchObject({ reward: 'groudon' })
    expect(me(s).quest!.items).toEqual([])
    expect(s.tension.value).toBe(before + pack.balance.trainers.maxie!.legendTensionGain!)
  })

  it('Archie: elite four member → Maxie drops the blue orb → research lab → Kyogre', () => {
    let s = patchMe(strong(game('archie'), { eliteFourBeaten: [0] }), f => ({ ...f, buildings: { ...f.buildings, 'research-lab': 3 } }))
    s = beatBosses(advanceQuests(s, pack))
    expect(completed(s)).toMatchObject({ reward: 'kyogre' })
  })
})

describe('legends and rewards (R-4)', () => {
  it('a legend already claimed elsewhere gives rare candies instead (T6)', () => {
    let s = patchMe(game('giovanni'), f => ({ ...f, buildings: { ...f.buildings, 'research-lab': 3 }, league: { ...f.league, champion: true, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] } }))
    s = { ...s, legends: { mewtwo: 'johto' } }
    const candies = me(s).resources['rare-candy'] ?? 0
    s = advanceQuests(s, pack)
    expect(completed(s)).toMatchObject({ reward: 'mewtwo', substitute: true })
    expect(me(s).resources['rare-candy']).toBe(candies + pack.balance.quests.substituteRareCandy)
    expect(me(s).pokemon.some(p => p.species === 'mewtwo')).toBe(false)
  })

  it("Red's champion reward: one unclaimed bird (T5), never a second copy", () => {
    let s = claimChampionLegend(game('red'), 'kanto', pack)
    expect(me(s).pokemon.filter(p => pack.legends.championCapture.includes(p.species))).toHaveLength(1)
    const first = Object.keys(s.legends)[0]!
    s = { ...s, legends: Object.fromEntries(pack.legends.championCapture.map(sp => [sp, 'hoenn'])) }
    const t = claimChampionLegend(s, 'kanto', pack)
    expect(t.factions).toEqual(s.factions)
    expect(pack.legends.championCapture).toContain(first)
    expect(claimChampionLegend(game('giovanni'), 'kanto', pack)).toEqual(game('giovanni'))
  })

  it('quest state survives a save round trip and month ends', () => {
    let s = beatBosses(advanceQuests(strong(game('brendan'), { eliteFourBeaten: [0] }), pack))
    s = advanceMonth(s, pack)
    expect(loadGame(serialize(s), pack)).toEqual(s)
  })
})

describe('Codex review #2 regressions', () => {
  it('I2: hideout targets held by another faction → substitute home nodes; never passed without storming', () => {
    let s = strong(game('red'))
    s = { ...s, turn: 5, nodes: s.nodes.map(n => (n.id === 'celadon-city' || n.id === 'saffron-city' ? { ...n, owner: 'johto' } : n)) }
    s = advanceQuests(s, pack)
    const recs = me(s).quest!.hideouts
    expect(recs.map(h => h.state)).toEqual(['active', 'active'])
    for (const h of recs) {
      expect(h.node).not.toBe(h.target)
      expect(pack.nodeIndex[h.node!]!.regionId).toBe('kanto')
      expect(pack.capitals.kanto).not.toBe(h.node)
    }
    s = advanceQuests({ ...s, turn: 6 }, pack)
    expect(me(s).quest!.step).toBe(0)
  })

  it('I2: with no free node the records wait (pending) and retry the next month', () => {
    let s = strong(game('red'))
    const kantoNodes = new Set(pack.regions.find(r => r.id === 'kanto')!.nodes.map(n => n.id))
    s = { ...s, turn: 5, nodes: s.nodes.map(n => (kantoNodes.has(n.id) && n.id !== pack.capitals.kanto ? { ...n, owner: 'johto' } : n)) }
    s = advanceQuests(s, pack)
    expect(me(s).quest!.hideouts.map(h => h.state)).toEqual(['active', 'pending']) // the capital is the only free target
    s = { ...s, turn: 6, nodes: s.nodes.map(n => (n.id === 'pewter-city' ? { ...n, owner: 'kanto' } : n)) }
    s = advanceQuests(s, pack)
    expect(me(s).quest!.hideouts.map(h => h.state)).toEqual(['active', 'active'])
    expect(me(s).quest!.step).toBe(0)
  })

  it('I3: rebels and minor uprisings never pick a node a hideout already holds', () => {
    let s = advanceQuests({ ...strong(game('red')), turn: 5 }, pack)
    // Only the hideout nodes would be eligible otherwise.
    const kantoNodes = pack.regions.find(r => r.id === 'kanto')!.nodes.map(n => n.id)
    s = { ...s, nodes: s.nodes.map(n => (kantoNodes.includes(n.id) && !['celadon-city', 'saffron-city'].includes(n.id) && n.id !== pack.capitals.kanto ? { ...n, owner: 'johto' } : n)) }
    s = patchMe(s, f => ({ ...f, stability: { ...f.stability, kanto: 5 } }))
    s = checkRebels(s, pack)
    s = checkUprisings({ ...s, tension: { ...s.tension, value: 50 } }, pack)
    const perNode = new Map<string, number>()
    for (const r of s.rebellions) perNode.set(r.nodeId, (perNode.get(r.nodeId) ?? 0) + 1)
    expect([...perNode.values()].every(n => n === 1)).toBe(true)
  })

  it('I4: quest saves need evidence for every passed step', () => {
    const base = strong(game('maxie'), { eliteFourBeaten: [0] })
    const bad = (fn: (f: Faction) => Faction) => () => loadGame(serialize(patchMe(base, fn)), pack)
    expect(bad(f => ({ ...f, quest: { ...f.quest!, step: 2 } }))).toThrow(/passed without beating its bosses/)
    expect(bad(f => ({ ...f, quest: { ...f.quest!, bossesDefeated: ['red'] } }))).toThrow(/not part of this quest/)
    expect(bad(f => ({ ...f, quest: { ...f.quest!, items: ['red-orb'] } }))).toThrow(/held without beating archie/)
    expect(bad(f => ({ ...f, quest: { ...f.quest!, items: ['blue-orb'], bossesDefeated: ['archie'] } }))).toThrow(/does not belong to this quest/)
    expect(bad(f => ({ ...f, quest: { ...f.quest!, step: 4, done: true, bossesDefeated: ['archie'], items: [] }, buildings: { 'research-lab': 3 } }))).toThrow(/not in the legend registry/)
    expect(bad(f => ({ ...f, quest: null }))).toThrow(/quest "ancient-awakening" missing/)
    expect(bad(f => ({ ...f, league: { ...f.league, eliteFourBeaten: [] }, quest: { ...f.quest!, step: 1 } }))).toThrow(/passed without beating an elite four member/)
    const red = strong(game('red'))
    expect(() => loadGame(serialize(patchMe(red, f => ({ ...f, quest: { ...f.quest!, step: 1 } }))), pack)).toThrow(/passed without clearing every hideout/)
  })

  it('v11 saves migrate: hideoutsSpawned → per-node records (active force → active, gone → cleared)', () => {
    let s = advanceQuests({ ...strong(game('red')), turn: 5 }, pack)
    s = storm(s, 'celadon-city')
    const raw = JSON.parse(serialize(s))
    raw.schemaVersion = 11
    for (const f of raw.factions) if (f.quest) { delete f.quest.hideouts; f.quest.hideoutsSpawned = f.id === 'kanto' }
    const loaded = loadGame(JSON.stringify(raw), pack)
    expect(loaded.schemaVersion).toBe(15)
    expect(me(loaded).quest!.hideouts.map(h => h.state).sort()).toEqual(['active', 'cleared'])
  })
})
