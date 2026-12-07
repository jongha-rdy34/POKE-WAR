import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { deserialize, serialize } from '../../../src/core/serialize.ts'
import type { Faction, GameState } from '../../../src/core/types.ts'
import { issueCommand, newGame } from '../../../src/systems/index.ts'
import { makePokemon } from '../../../src/systems/roster/pokemon.ts'
import { gainExp } from '../../../src/systems/roster/evolution.ts'
import { checkMilestones, rewardOptions } from '../../../src/systems/trainers/rewards.ts'
import { topLevel } from '../../../src/systems/conquest/invade.ts'
import { availableBosses, bossNode, challengeBossWithLogs } from '../../../src/systems/trainers/quests.ts'
import { recommendFormation } from '../../../src/systems/battle/deploy.ts'

const pack = parseContentPack(readContentDir('content'))
const sinnoh = (trainer: 'lucas' | 'cynthia', controller: 'player' | 'ai' = 'player'): GameState => {
  const s = newGame({ seed: 3, playerRegion: 'sinnoh', playerTrainer: trainer, gender: 'male', length: 36, ...(trainer === 'lucas' ? { starterChoice: 'piplup' } : {}) }, pack)
  return controller === 'player' ? s : { ...s, factions: s.factions.map(f => (f.id === 'sinnoh' ? { ...f, controller: 'ai' } : f)) }
}
const me = (s: GameState) => s.factions.find(f => f.id === 'sinnoh')!
const withTeam = (s: GameState, level: number, n = 6, species = 'garchomp'): GameState => ({
  ...s, factions: s.factions.map(f => (f.id === 'sinnoh' ? { ...f, pokemon: Array.from({ length: n }, (_, i) => makePokemon(`t${i}`, species, level, pack)) } : f)),
})
const patch = (s: GameState, fn: (f: Faction) => Faction): GameState => ({ ...s, factions: s.factions.map(f => (f.id === 'sinnoh' ? fn(f) : f)) })

describe('phase 15 T1: Lucas/Dawn — start and the Chosen One stages', () => {
  it('starts with the chosen starter and Starly', () => {
    expect(me(sinnoh('lucas')).pokemon.map(p => p.species).sort()).toEqual(['piplup', 'starly'])
  })
  it('top-6 average 30: the player picks one of three Hisuian starters (Lv36), once', () => {
    let s = checkMilestones(withTeam(sinnoh('lucas'), 31), pack, topLevel)
    const r = me(s).pendingRewards!
    expect(r).toHaveLength(1)
    expect(r[0]!.options.map(o => o.species.map(x => `${x.id}:${x.level}`).join())).toEqual(['typhlosion-hisui:36', 'decidueye-hisui:36', 'samurott-hisui:36'])
    s = issueCommand(s, { type: 'choose-reward', faction: 'sinnoh', rewardId: r[0]!.id, option: 2 }, pack)
    expect(me(s).pokemon.some(p => p.species === 'samurott-hisui' && p.level === 36)).toBe(true)
    expect(me(s).pendingRewards).toEqual([])
    expect(me(checkMilestones(s, pack, topLevel)).pendingRewards).toEqual([]) // received once
  })
  it('50 → 3000 pokedollars at once; 70 → the three Hisui-era pokemon at Lv70; the AI picks at once', () => {
    const before = me(sinnoh('lucas', 'ai')).resources.pokedollar ?? 0
    const s = checkMilestones(withTeam(sinnoh('lucas', 'ai'), 72), pack, topLevel)
    expect(me(s).milestones).toEqual([30, 50, 70])
    expect(me(s).pendingRewards ?? []).toEqual([])
    expect((me(s).resources.pokedollar ?? 0) - before).toBe(3000)
    for (const sp of ['ursaluna', 'kleavor', 'sneasler']) expect(me(s).pokemon.find(p => p.species === sp)?.level, sp).toBe(70)
    expect(me(s).pokemon.filter(p => p.species.endsWith('-hisui'))).toHaveLength(1)
  })
  it('a legend held elsewhere leaves the options; nothing left becomes 3000', () => {
    const s0 = withTeam(sinnoh('lucas'), 50)
    const held = { ...s0, legends: { mesprit: 'kanto', azelf: 'johto' } }
    expect(rewardOptions([[{ pool: ['mesprit', 'azelf', 'uxie'], pick: 1, level: null }]], held, pack, () => 80)).toEqual([{ species: [{ id: 'uxie', level: 80 }], pokedollar: 0 }])
    const all = { ...s0, legends: { mesprit: 'kanto', azelf: 'johto', uxie: 'hoenn' } }
    expect(rewardOptions([[{ pool: ['mesprit', 'azelf', 'uxie'], pick: 1, level: null }]], all, pack, () => 80)).toEqual([{ species: [], pokedollar: 3000 }])
  })
  it('a pending reward survives a save round-trip', () => {
    const s = checkMilestones(withTeam(sinnoh('lucas'), 31), pack, topLevel)
    expect(me(deserialize(serialize(s))).pendingRewards).toEqual(me(s).pendingRewards)
  })
})

describe('phase 15 T1: the Creator\'s Trial', () => {
  const champion = (s: GameState) => patch(s, f => ({ ...f, league: { ...f.league, champion: true }, quest: { ...f.quest!, step: 1 } }))
  it('appears after the champion step, anywhere; one battle, then rewards by knockouts and it is gone', () => {
    let s = champion(withTeam(sinnoh('lucas'), 60))
    const [trial] = availableBosses(s, 'sinnoh', pack)
    expect(trial!.boss.id).toBe('creator-trial')
    // A squad next to (or on) the node: put it there for the test.
    const squad = me(s).squads[0]!
    s = patch(s, f => ({ ...f, squads: [{ ...squad, nodeId: trial!.nodeId, pokemonIds: f.pokemon.map(p => p.id) }] }))
    const units = recommendFormation(me(s).pokemon.map(p => ({ pokemonId: p.id, species: p.species })), 'attacker', 'league', pack)
    const r = challengeBossWithLogs(s, { type: 'challenge-boss', faction: 'sinnoh', bossId: 'creator-trial', squadId: squad.id, tactic: 'aggressive', units }, pack)
    expect(r.logs).toHaveLength(1)
    const kos = r.logs[0]!.units.filter(u => u.side === 'defender' && u.fainted).length
    expect(me(r.state).quest!.done).toBe(true)
    expect(availableBosses(r.state, 'sinnoh', pack)).toEqual([])
    const pending = me(r.state).pendingRewards ?? []
    if (kos === 0) expect(pending).toEqual([])
    else expect(pending[0]!.title).toContain(`${kos}마리`)
    // The trial legends fight at top-6 average + 5.
    expect(r.logs[0]!.units.filter(u => u.side === 'defender').every(u => u.level === 65)).toBe(true)
  })
})

describe('decision 2026-12-07: the Creator\'s Trial stands on a Sinnoh non-capital node only', () => {
  it('for many seeds', () => {
    const boss = pack.bosses.find(b => b.id === 'creator-trial')!
    for (let seed = 1; seed <= 30; seed++) {
      const s = { ...sinnoh('lucas'), seed }
      const node = bossNode(s, boss, 'sinnoh', pack)
      expect(pack.nodeIndex[node]!.regionId, `seed ${seed}`).toBe('sinnoh')
      expect(pack.nodeIndex[node]!.node.capital).toBe(false)
    }
  })
})

describe('phase 15 T2: Cynthia', () => {
  it('starts with her six; the Gible family gains 50% more exp', () => {
    const s = sinnoh('cynthia')
    expect(me(s).pokemon.map(p => p.species).sort()).toEqual(['budew', 'feebas', 'gible', 'riolu', 'spiritomb', 'togepi'])
    const gible = me(s).pokemon.find(p => p.species === 'gible')!
    const riolu = me(s).pokemon.find(p => p.species === 'riolu')!
    const after = gainExp(gainExp(s, 'sinnoh', gible.id, 100, pack), 'sinnoh', riolu.id, 100, pack)
    const gain = (id: string, from: number) => me(after).pokemon.find(p => p.id === id)!.exp - from
    expect(gain(gible.id, gible.exp)).toBe(150)
    expect(gain(riolu.id, riolu.exp)).toBe(100)
  })
  it('Cyrus then Giratina in one challenge; winning both gives Giratina at its battle level', () => {
    let s = patch(withTeam(sinnoh('cynthia'), 95, 6, 'arceus'), f => ({ ...f, league: { ...f.league, champion: true }, quest: { ...f.quest!, step: 1 } }))
    const squad = me(s).squads[0]!
    s = patch(s, f => ({ ...f, squads: [{ ...squad, nodeId: 'veilstone-city', pokemonIds: f.pokemon.map(p => p.id) }] }))
    const units = recommendFormation(me(s).pokemon.map(p => ({ pokemonId: p.id, species: p.species })), 'attacker', 'league', pack)
    const r = challengeBossWithLogs(s, { type: 'challenge-boss', faction: 'sinnoh', bossId: 'cyrus', squadId: squad.id, tactic: 'aggressive', units }, pack)
    expect(r.logs).toHaveLength(2)
    expect(r.logs[1]!.units.find(u => u.side === 'defender')!.species).toBe('giratina')
    expect(me(r.state).quest!.done).toBe(true)
    const g = me(r.state).pokemon.find(p => p.species === 'giratina')!
    expect(g.level).toBe(100)
    expect(r.state.legends.giratina).toBe('sinnoh')
  })
})
