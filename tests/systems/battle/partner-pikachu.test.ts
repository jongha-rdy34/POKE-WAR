import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { battleMove, movesForSpecies } from '../../../src/content/moves.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { createRng } from '../../../src/core/rng.ts'
import type { GameState } from '../../../src/core/types.ts'
import { createPlayback, DASH_TICKS, TWEEN_TICKS } from '../../../src/battle-view/playback.ts'
import { ownUnits } from '../../../src/systems/battle/deploy.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import type { BattleSetup, BattleUnitSetup } from '../../../src/systems/battle/types.ts'
import { gainExp } from '../../../src/systems/roster/evolution.ts'
import { expForLevel } from '../../../src/systems/roster/exp.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'
import { newGame } from '../../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const sp = pack.species['pikachu-partner']!
const red = (): GameState => newGame({ seed: 3, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const unit = (id: string, species: string, x: number, y: number, extra: Partial<BattleUnitSetup> = {}): BattleUnitSetup =>
  ({ pokemonId: id, species, level: 50, hp: computeStats(pack.species[species]!, 50, pack.balance).hp, role: 'assault', cell: { x, y }, ...extra })
const side = (units: BattleUnitSetup[]) => ({ faction: null, commander: null, tactic: 'aggressive' as const, modifiers: { damageDealt: 1, damageTaken: 1 }, units })

describe('partner pikachu (SPEC-delta-partner-moves §3)', () => {
  it('is its own electric species with the given base stats and no evolution; red starts with it', () => {
    expect(sp).toMatchObject({ types: ['electric'], baseStats: { hp: 45, attack: 120, defense: 50, spAttack: 120, spDefense: 60, speed: 120 } })
    expect(sp.evolution.to).toEqual([])
    expect(sp.sprites.front).toBe(pack.species.pikachu!.sprites.front)
    const mine = kanto(red()).pokemon.filter(p => p.species === 'pikachu-partner')
    expect(mine).toHaveLength(1)
    const s = gainExp(red(), 'kanto', mine[0]!.id, expForLevel(sp.growthRate, 60), pack, true)
    expect(kanto(s).pokemon.find(p => p.id === mine[0]!.id)!.species).toBe('pikachu-partner')
  })

  it('uses thunderbolt until its faction is champion, then volt tackle', () => {
    expect(movesForSpecies(sp, pack)).toEqual(['thunderbolt'])
    expect(movesForSpecies(sp, pack, true)).toEqual(['volt-tackle'])
    const s = red()
    const id = kanto(s).pokemon.find(p => p.species === 'pikachu-partner')!.id
    const order = [{ pokemonId: id, role: 'assault' as const, cell: { x: 0, y: 0 } }]
    expect(ownUnits(s, 'kanto', order)[0]!.champion).toBeUndefined()
    const champ: GameState = { ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3], champion: true } } : f)) }
    expect(ownUnits(champ, 'kanto', order)[0]!.champion).toBe(true)
  })

  it('volt tackle: physical 120, no recoil, cooldown = melee cooldown / 1.5', () => {
    const vt = battleMove(pack.moves['volt-tackle']!, pack)
    expect(vt).toMatchObject({ damageClass: 'physical', power: 120, dash: true, range: 1 })
    const melee120 = battleMove(pack.moves['close-combat']!, pack) // also physical contact 120
    expect(Math.abs(vt.cooldownTicks - melee120.cooldownTicks / 1.5)).toBeLessThanOrEqual(1)
  })

  describe('dash in battle', () => {
    const setup: BattleSetup = {
      kind: 'war',
      attacker: side([unit('p', 'pikachu-partner', 0, 3, { champion: true })]),
      defender: side([unit('a', 'alakazam', 11, 0), unit('b', 'gengar', 10, 6)]),
    }
    const log = simulateBattle(setup, createRng(4), pack).log

    it('goes straight next to its target from across the field, ignoring move limits, then hits in the same tick', () => {
      const first = log.events.findIndex(e => e.unit === 0)
      const dash = log.events[first]!
      expect(dash).toMatchObject({ tick: 1, type: 'dash', unit: 0, from: { x: 0, y: 3 } })
      if (dash.type !== 'dash') throw new Error('expected dash')
      const target = log.units[dash.target]!
      expect(Math.abs(dash.to.x - target.start.x) + Math.abs(dash.to.y - target.start.y)).toBe(1)
      expect(log.events.slice(first + 1, first + 3)).toMatchObject([
        { tick: 1, type: 'use-move', unit: 0, move: 'volt-tackle', target: dash.target },
        { tick: 1, unit: 0, target: dash.target },
      ])
      expect(log.events.some(e => e.type === 'move' && e.unit === 0 && e.tick === 1)).toBe(false)
    })

    it('dash and hit are one action: no other event comes between them, so it takes no damage before hitting (CX2)', () => {
      const dashes = log.events.flatMap((e, i) => (e.type === 'dash' ? [i] : []))
      expect(dashes.length).toBeGreaterThan(0)
      for (const i of dashes) {
        const e = log.events[i]!
        // Immediately: use-move of the dasher on the same tick, then its own damage/miss.
        expect(log.events[i + 1]).toMatchObject({ tick: e.tick, type: 'use-move', unit: e.unit, move: 'volt-tackle' })
        expect(log.events[i + 2]).toMatchObject({ tick: e.tick, unit: e.unit })
        expect(['damage', 'miss']).toContain(log.events[i + 2]!.type)
      }
      expect(log.units[0]!.moves).toEqual(['volt-tackle'])
    })

    it('replays as a fast dash (DASH_TICKS) instead of a walk', () => {
      expect(DASH_TICKS).toBeLessThan(TWEEN_TICKS)
      const pb = createPlayback(log)
      const mid = pb.at(1 + DASH_TICKS / 2).units[0]!
      expect(mid.dashing).toBe(true)
      expect(pb.at(1 + DASH_TICKS).units[0]!.dashing).toBe(false)
    })

    it('is deterministic', () => {
      expect(simulateBattle(setup, createRng(4), pack).log).toEqual(log)
    })
  })
})
