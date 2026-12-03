import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import type { DeployOrder, Faction, GameState } from '../../../src/core/types.ts'
import { applyBattleResult } from '../../../src/systems/battle/apply.ts'
import type { BattleLog } from '../../../src/systems/battle/types.ts'
import { collectIncome } from '../../../src/systems/economy/income.ts'
import { challengeGymWithLogs, challengeLeagueWithLogs } from '../../../src/systems/league/challenge.ts'
import { makePokemon, recordDex } from '../../../src/systems/roster/pokemon.ts'
import { factionModifiers } from '../../../src/systems/trainers/abilities.ts'
import { advanceQuests } from '../../../src/systems/trainers/quests.ts'
import { commandBlocker, issueCommand, newGame } from '../../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const T = pack.balance.trainers
const g = (region: string, trainer: string, starter?: string): GameState =>
  newGame({ seed: 23, playerRegion: region, playerTrainer: trainer, gender: 'male', length: 36, ...(starter ? { starterChoice: starter } : {}) }, pack)
const me = (s: GameState) => s.factions.find(f => f.controller === 'player')!
const patchMe = (s: GameState, fn: (f: Faction) => Faction): GameState => ({ ...s, factions: s.factions.map(f => (f.controller === 'player' ? fn(f) : f)) })
const strong = (s: GameState): GameState => patchMe(s, f => recordDex({ ...f, pokemon: Array.from({ length: 6 }, (_, i) => makePokemon(`s${i}`, 'tyranitar', 100, pack)) }, ['tyranitar']))
const order = (s: GameState): DeployOrder[] => me(s).pokemon.map((p, i) => ({ pokemonId: p.id, role: 'assault' as const, cell: { x: 0, y: i } }))

describe('R-1 abilities from balance.trainers', () => {
  it('Red: +5 pokeballs per gym, a rare candy per elite four member, a legendary bird as champion', () => {
    let s = patchMe(strong(g('kanto', 'red', 'charmander')), f => ({ ...f, squads: [{ ...f.squads[0]!, nodeId: 'pewter-city', pokemonIds: f.pokemon.map(p => p.id) }] }))
    const balls = me(s).resources.pokeballs!
    const won = challengeGymWithLogs(s, { type: 'challenge-gym', faction: 'kanto', gymId: 'pewter', squadId: me(s).squads[0]!.id, tactic: 'aggressive', units: order(s) }, pack).state
    expect(me(won).resources.pokeballs).toBe(balls + pack.balance.league.gymReward.pokeballs! + T.red!.gymRewardPokeballs!)
    s = patchMe(strong(g('kanto', 'red', 'charmander')), f => ({ ...f, badges: 8, league: { ...f.league, gymsBeaten: pack.leagues.kanto!.gyms.map(x => x.id) }, squads: [{ ...f.squads[0]!, pokemonIds: f.pokemon.map(p => p.id) }] }))
    const candy = me(s).resources['rare-candy'] ?? 0
    let run = s
    for (const opponent of [0, 1, 2, 3, 'champion'] as const) {
      run = challengeLeagueWithLogs(run, { type: 'challenge-league', faction: 'kanto', opponent, squadId: me(run).squads[0]!.id, tactic: 'aggressive', units: order(run) }, pack).state
      run = { ...run, turn: run.turn + 1 }
    }
    expect(me(run).league.champion).toBe(true)
    expect(me(run).resources['rare-candy']).toBe(candy + 4 * T.red!.eliteFourRewardRareCandy!)
    expect(me(run).pokemon.some(p => pack.legends.championCapture.includes(p.species))).toBe(true)
  })

  it('Giovanni: +15% pokedollars every month, 5 pokeballs every 3 months', () => {
    const red = collectIncome(g('kanto', 'red', 'charmander'), pack)
    const gio0 = g('kanto', 'giovanni')
    const gio = collectIncome(gio0, pack)
    const gained = (s: GameState, s0: GameState, r: string) => me(s).resources[r]! - me(s0).resources[r]!
    const base = gained(red, g('kanto', 'red', 'charmander'), 'pokedollar')
    expect(gained(gio, gio0, 'pokedollar')).toBe(Math.floor(base * (1 + T.giovanni!.monthlyPokedollarBonus!)))
    const third = collectIncome({ ...gio0, turn: 2 }, pack)
    expect(gained(third, gio0, 'pokeballs') - gained(gio, gio0, 'pokeballs')).toBe(T.giovanni!.pokeballBundleSize)
  })

  it('Ethan: damage dealt +10%; Archie: water moves +10%; others neutral', () => {
    expect(factionModifiers(me(g('johto', 'ethan', 'cyndaquil')), pack)).toEqual({ damageDealt: 1 + T.ethan!.movePowerBonus!, damageTaken: 1 })
    expect(factionModifiers(me(g('hoenn', 'archie')), pack)).toEqual({ damageDealt: 1, damageTaken: 1, typePower: { water: T.archie!.waterPowerBonus } })
    expect(factionModifiers(me(g('kanto', 'red', 'charmander')), pack)).toEqual({ damageDealt: 1, damageTaken: 1 })
  })

  it('Silver: +30% battle exp when winning only', () => {
    const base = g('johto', 'silver')
    const mon = makePokemon('m', 'totodile', 20, pack)
    const s = patchMe(base, f => ({ ...f, pokemon: [mon] }))
    const log = (winner: 'attacker' | 'defender'): BattleLog => ({
      kind: 'war', grid: { width: 12, height: 8 }, ticksPerSecond: 10, events: [], result: { winner, reason: 'wipeout', ticks: 10 },
      units: [
        { unit: 0, side: 'attacker', pokemonId: 'm', species: 'totodile', level: 20, maxHp: 50, hpStart: 50, hpEnd: 50, start: { x: 0, y: 0 }, fainted: false, withdrawn: false, moves: [] },
        { unit: 1, side: 'defender', pokemonId: 'e', species: 'rattata', level: 20, maxHp: 50, hpStart: 50, hpEnd: 0, start: { x: 11, y: 0 }, fainted: true, withdrawn: false, moves: [] },
      ],
    })
    const exp = (w: 'attacker' | 'defender') => me(applyBattleResult(s, log(w), { attacker: 'johto', defender: null }, pack)).pokemon[0]!.exp - mon.exp
    expect(Math.abs(exp('attacker') - exp('defender') * (1 + T.silver!.battleWinExpBonus!))).toBeLessThanOrEqual(2)
  })
})

describe('forced hideouts can be stormed by their owner', () => {
  it('the owner invades its own occupied node and clears the quest step', () => {
    let s = advanceQuests({ ...strong(g('kanto', 'red', 'charmander')), turn: 5 }, pack)
    const node = 'celadon-city'
    const neighbour = pack.regions.flatMap(r => r.edges).find(e => e.from === node || e.to === node)!
    const from = neighbour.from === node ? neighbour.to : neighbour.from
    s = patchMe(s, f => ({ ...f, squads: [{ id: 'sq-kanto-1', nodeId: from, pokemonIds: f.pokemon.filter(p => p.species === 'tyranitar').map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }], nextSquadId: 2 }))
    const cmd = { type: 'invade' as const, faction: 'kanto', squadId: 'sq-kanto-1', target: node, tactic: 'aggressive' as const, units: order(s).filter(o => o.pokemonId.startsWith('s')).map((o, i) => ({ ...o, cell: { x: 2, y: i } })) }
    expect(commandBlocker(s, cmd, pack)).toBeNull()
    s = issueCommand(s, cmd, pack)
    expect(s.rebellions.some(r => r.nodeId === node)).toBe(false)
    expect(s.nodes.find(n => n.id === node)!.owner).toBe('kanto')
  })
})
