import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { createPlayback } from '../../src/battle-view/playback.ts'
import { parseContentPack, type ContentPack } from '../../src/content/load.ts'
import type { LegendMoveDef } from '../../src/content/schema.ts'
import { createRng } from '../../src/core/rng.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import type { BattleEvent, BattleSetup } from '../../src/systems/battle/types.ts'
import { computeStats } from '../../src/systems/roster/stats.ts'

const base = parseContentPack(readContentDir('content'))
const def = (d: Partial<LegendMoveDef> & Pick<LegendMoveDef, 'id' | 'shape'>): LegendMoveDef =>
  ({ name: d.id, type: 'psychic', class: 'special', power: 60, range: 'inf', accuracy: null, statuses: [], ...d }) as LegendMoveDef
const pack: ContentPack = {
  ...base,
  legendMoves: {
    mewtwo: [
      def({ id: 'sight', shape: { kind: 'target-square', size: 3 }, delayTicks: 20 }),
      def({ id: 'glare', class: 'status', power: null, shape: { kind: 'all-enemies' }, stun: { ticks: 5 } }),
      def({ id: 'roost', class: 'status', power: null, range: null, shape: { kind: 'single' }, heal: { percent: 0.25, to: 'self' } }),
    ],
  },
}
const u = (id: string, sp: string, x: number, y: number, share = 1) => ({ pokemonId: id, species: sp, level: 60, hp: Math.round(computeStats(pack.species[sp]!, 60, pack.balance).hp * share), role: 'assault' as const, cell: { x, y } })
const side = (units: ReturnType<typeof u>[]) => ({ faction: null, commander: null, tactic: 'aggressive' as const, modifiers: { damageDealt: 1, damageTaken: 1 }, units })
const setup: BattleSetup = { kind: 'war', attacker: side([u('m', 'mewtwo', 2, 3, 0.4)]), defender: side([u('a', 'snorlax', 9, 1), u('b', 'snorlax', 10, 4), u('c', 'snorlax', 9, 6)]) }
const log = simulateBattle(setup, createRng(5), pack).log
const play = createPlayback(log)

describe('playback of legend moves (phase 12 L5)', () => {
  it('a delayed blast is marked (warn) until it lands; move cells show briefly', () => {
    const d = log.events.find(e => e.type === 'delayed') as Extract<BattleEvent, { type: 'delayed' }>
    const mid = play.at((d.tick + d.hitTick) / 2)
    expect(mid.marks.some(m => m.kind === 'warn' && m.cells.length === d.cells.length)).toBe(true)
    expect(play.at(d.hitTick + 1).marks.some(m => m.kind === 'warn')).toBe(false)
    const use = log.events.find(e => e.type === 'use-move' && e.cells) as Extract<BattleEvent, { type: 'use-move' }>
    expect(play.at(use.tick + 1).marks.some(m => m.kind === 'area' && m.move === use.move)).toBe(true)
  })

  it('stunned units carry the state while it lasts', () => {
    const s = log.events.find(e => e.type === 'status' && e.kind === 'stun') as Extract<BattleEvent, { type: 'status' }>
    expect(play.at(s.tick + 1).units[s.target]!.statuses).toContain('stun')
    expect(play.at(s.untilTick + 1).units[s.target]!.statuses).not.toContain('stun')
  })

  it('heals move the HP bar and the replay ends on hpEnd', () => {
    const h = log.events.find(e => e.type === 'heal') as Extract<BattleEvent, { type: 'heal' }>
    expect(h).toBeDefined()
    expect(play.at(h.tick).units[h.target]!.hp).toBe(h.hpAfter)
    expect(play.at(play.duration).units.map(x => x.hp)).toEqual(log.units.map(x => x.hpEnd))
  })
})
