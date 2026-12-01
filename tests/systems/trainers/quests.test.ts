import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { DeployOrder, Faction, GameState } from '../../../src/core/types.ts'
import { makePokemon, recordDex } from '../../../src/systems/roster/pokemon.ts'
import { advanceQuests, availableBosses, bossNode, challengeBossWithLogs, claimChampionLegend } from '../../../src/systems/trainers/quests.ts'
import { advanceMonth, commandBlocker, newGame } from '../../../src/systems/index.ts'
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
    s = patchMe({ ...s, turn: s.turn + 1 }, f => ({ ...f, armyNodeId: nodeId }))
    const cmd = { type: 'challenge-boss' as const, faction: me(s).id, bossId: boss.id, tactic: 'aggressive' as const, units: team(s) }
    expect(commandBlocker(s, cmd, pack)).toBeNull()
    const r = challengeBossWithLogs(s, cmd, pack)
    expect(r.logs[0]!.result.winner).toBe('attacker')
    s = r.state
  }
  return s
}
const completed = (s: GameState) => s.log.find(e => e.type === 'quest-completed')

describe('quests (R-3): every trainer has its quest at the start', () => {
  it.each(Object.keys(START))('%s', t => {
    const q = me(game(t as keyof typeof START)).quest
    expect(q).toMatchObject({ step: 0, done: false })
    expect(pack.quests.find(x => x.id === q!.id)!.trainer).toBe(t)
  })
})

describe('the seven quest paths', () => {
  it('Red: rocket hideouts at month 6 (Saffron, Celadon) → retake both → elite four → Giovanni → Mewtwo', () => {
    let s = strong(game('red'))
    s = advanceQuests({ ...s, turn: 4 }, pack)
    expect(s.rebellions).toEqual([])
    s = advanceQuests({ ...s, turn: 5 }, pack)
    const hideouts = s.rebellions.filter(r => r.kind === 'hideout')
    expect(hideouts.map(r => r.nodeId).sort()).toEqual(['celadon-city', 'saffron-city'])
    expect(s.nodes.find(n => n.id === 'saffron-city')!.owner).toBe('kanto') // the capital is not lost
    // Hideouts can be attacked by the owner; moving a squad in is refused.
    expect(commandBlocker(s, { type: 'move-squad', faction: 'kanto', squadId: 'x', to: 'saffron-city' }, pack)).not.toBeNull()
    s = { ...s, rebellions: [] } // retaken (invasion of hideouts is covered in invasion tests below)
    s = advanceQuests(s, pack)
    expect(me(s).quest!.step).toBe(1) // waiting for the elite four
    s = advanceQuests(patchMe(s, f => ({ ...f, league: { ...f.league, eliteFourCleared: true, eliteFourBest: 4 } })), pack)
    expect(availableBosses(s, 'kanto', pack).map(b => b.boss.id)).toEqual(['giovanni'])
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'mewtwo', substitute: false })
    expect(s.legends.mewtwo).toBe('kanto')
  })

  it('Giovanni: research lab Lv3 → champion → Mewtwo', () => {
    let s = patchMe(game('giovanni'), f => ({ ...f, buildings: { ...f.buildings, 'research-lab': 3 } }))
    s = advanceQuests(s, pack)
    expect(me(s).quest!.step).toBe(1)
    s = advanceQuests(patchMe(s, f => ({ ...f, league: { ...f.league, champion: true, eliteFourCleared: true } })), pack)
    expect(completed(s)).toMatchObject({ reward: 'mewtwo' })
  })

  it('Ethan: champion → special boss Red (New Bark Town) → Ho-Oh', () => {
    let s = advanceQuests(strong(game('ethan'), { champion: true, eliteFourCleared: true }), pack)
    const red = availableBosses(s, 'johto', pack)
    expect(red.map(b => [b.boss.id, b.nodeId])).toEqual([['red', 'new-bark-town']])
    expect(s.log.some(e => e.type === 'boss-appeared' && e.boss === 'red')).toBe(true)
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'ho-oh' })
  })

  it('Silver: champion → special boss Giovanni (Viridian, reachable from New Bark Town) → Lugia', () => {
    let s = advanceQuests(strong(game('silver'), { champion: true, eliteFourCleared: true }), pack)
    expect(availableBosses(s, 'johto', pack)[0]!.nodeId).toBe('viridian-city')
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'lugia' })
  })

  it('Brendan: one elite four member beaten → Maxie and Archie appear in Hoenn → beat both → Rayquaza', () => {
    let s = advanceQuests(strong(game('brendan'), { eliteFourBest: 1 }), pack)
    const bosses = availableBosses(s, 'hoenn', pack)
    expect(bosses.map(b => b.boss.id).sort()).toEqual(['archie', 'maxie'])
    for (const b of bosses) expect(pack.nodeIndex[b.nodeId]!.regionId).toBe('hoenn')
    expect(bossNode(s, bosses[0]!.boss, 'hoenn', pack)).toBe(bosses[0]!.nodeId) // stable
    s = beatBosses(s)
    expect(completed(s)).toMatchObject({ reward: 'rayquaza' })
  })

  it('Maxie: elite four member → Archie drops the red orb → research lab Lv3 → offered → Groudon, tension +20', () => {
    let s = advanceQuests(strong(game('maxie'), { eliteFourBest: 1 }), pack)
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
    let s = patchMe(strong(game('archie'), { eliteFourBest: 1 }), f => ({ ...f, buildings: { ...f.buildings, 'research-lab': 3 } }))
    s = beatBosses(advanceQuests(s, pack))
    expect(completed(s)).toMatchObject({ reward: 'kyogre' })
  })
})

describe('legends and rewards (R-4)', () => {
  it('a legend already claimed elsewhere gives rare candies instead (T6)', () => {
    let s = patchMe(game('giovanni'), f => ({ ...f, buildings: { ...f.buildings, 'research-lab': 3 }, league: { ...f.league, champion: true, eliteFourCleared: true } }))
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
    let s = beatBosses(advanceQuests(strong(game('brendan'), { eliteFourBest: 1 }), pack))
    s = advanceMonth(s, pack)
    expect(loadGame(serialize(s), pack)).toEqual(s)
  })
})
