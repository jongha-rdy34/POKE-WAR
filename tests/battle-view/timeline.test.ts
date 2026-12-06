import { describe, expect, it } from 'vitest'
import { createPlayback } from '../../src/battle-view/playback.ts'
import { advance, buildHolds, currentHold, PRESENTATION, START, type Presentation } from '../../src/battle-view/timeline.ts'
import { createRng } from '../../src/core/rng.ts'
import { randomSetup, speciesPool } from '../../src/systems/battle/sample.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const r = randomSetup(createRng(7), pack, 'league', speciesPool(pack, 'any'), speciesPool(pack, 'any'))
const log = simulateBattle(r.setup, r.rng, pack).log
const hero = log.units[0]!
// Pretend unit 0's species is a super legend whose moves all show a cut-in.
const pres: Presentation = { tiers: { [hero.species]: 'box' }, moves: Object.fromEntries(hero.moves.map(m => [m, { cutIn: true }])) }
const uses = log.events.filter(e => e.type === 'use-move' && log.units[e.unit]!.species === hero.species)
const tps = log.ticksPerSecond

/** Run the clock to the end with 1/60 s frames. */
function run(speed: number, holds: ReturnType<typeof buildHolds>) {
  let c = START
  let t = 0
  const end = createPlayback(log).duration
  let frozenOk = true
  while (c.tick < end) {
    const h = currentHold(c, holds)
    if (h && c.tick !== h.tick) frozenOk = false
    c = advance(c, 1 / 60, speed, holds, tps)
    t += 1 / 60
  }
  return { seconds: t, clock: c, frozenOk }
}

describe('display timeline with cut-in holds (phase 12 L2)', () => {
  it('a hold for every use of a cut-in move by a super legend: first full, repeats short', () => {
    expect(uses.length).toBeGreaterThan(1)
    const holds = buildHolds(log, pres, { shortRepeats: true, reduced: false })
    expect(holds.map(h => h.tick)).toEqual(uses.map(e => e.tick))
    const firstOf = new Set<string>()
    for (const h of holds) {
      expect(h.full).toBe(!firstOf.has(h.move))
      expect(h.seconds).toBe(h.full ? 1.0 : 0.4)
      firstOf.add(h.move)
    }
    expect(buildHolds(log, pres, { shortRepeats: false, reduced: false }).every(h => h.full && h.seconds === 1)).toBe(true)
    expect(buildHolds(log, pres, { shortRepeats: true, reduced: true }).every(h => h.seconds === 0.4)).toBe(true)
    // Not a super legend, or the shipped presentation (no moves yet): no holds.
    expect(buildHolds(log, { ...pres, tiers: { [hero.species]: 'legend' } }, { shortRepeats: true, reduced: false })).toEqual([])
    expect(buildHolds(log, PRESENTATION, { shortRepeats: true, reduced: false })).toEqual([])
  })

  it('the battle stops during a hold, then plays on to the same final HP (hpEnd)', () => {
    const holds = buildHolds(log, pres, { shortRepeats: true, reduced: false })
    const total = holds.reduce((a, h) => a + h.seconds, 0)
    const duration = createPlayback(log).duration / tps
    const one = run(1, holds)
    expect(one.frozenOk).toBe(true)
    expect(one.clock.hold).toBe(holds.length)
    expect(one.seconds).toBeCloseTo(duration + total, 1)
    const two = run(2, holds)
    expect(two.seconds).toBeCloseTo((duration + total) / 2, 1)
    // 4×: no holds, only the battle.
    const four = run(4, holds)
    expect(four.seconds).toBeCloseTo(duration / 4, 1)
    expect(four.clock.hold).toBe(holds.length)
    const frame = createPlayback(log).at(one.clock.tick)
    expect(frame.units.map(u => u.hp)).toEqual(log.units.map(u => u.hpEnd))
  })
})

describe('Codex #9-4: switching to 4× during a cut-in', () => {
  it('ends the hold at once and the battle moves on', () => {
    const holds = buildHolds(log, pres, { shortRepeats: true, reduced: false })
    let c = START
    while (!currentHold(c, holds)) c = advance(c, 1 / 60, 1, holds, tps)
    const at = c.tick
    expect(c.holdLeft).toBeGreaterThan(0)
    c = advance(c, 0.05, 4, holds, tps)
    expect(currentHold(c, holds)).toBeNull()
    expect(c.holdLeft).toBe(0)
    expect(c.tick).toBeGreaterThan(at)
  })
})
