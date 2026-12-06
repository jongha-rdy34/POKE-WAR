import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { createRng } from '../../../src/core/rng.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import { randomSetup } from '../../../src/systems/battle/sample.ts'
import type { BattleLog, BattleSetup, BattleUnitSetup } from '../../../src/systems/battle/types.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'
import { createPlayback } from '../../../src/battle-view/playback.ts'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import type * as Timeline from '../../../src/battle-view/timeline.ts'
const clockExports: Record<string, unknown> = {}
const clockSource = readFileSync('src/battle-view/timeline.ts', 'utf8')
const clockJs = ts.transpileModule(clockSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
runInNewContext(clockJs, { exports: clockExports, require: () => ({ default: JSON.parse(readFileSync('content/presentation.json', 'utf8')) }) })
const { advance, currentHold, START } = clockExports as unknown as typeof Timeline
import { realDamage } from '../../../src/ui/battle-factors.ts'

const content = parseContentPack(readContentDir('content'))
const unit = (id: string, species: string, x: number, y: number, level = 50, hpShare = 1): BattleUnitSetup =>
  ({ pokemonId: id, species, level, hp: Math.max(1, Math.round(computeStats(content.species[species]!, level, content.balance).hp * hpShare)), role: 'hold', cell: { x, y } })
const side = (units: BattleUnitSetup[], tactic: BattleSetup['attacker']['tactic'] = 'aggressive') =>
  ({ faction: null, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units })
const ordinary = ['pikachu', 'snorlax', 'charmander', 'totodile', 'mareep', 'rattata', 'abra', 'pidgey', 'geodude', 'oddish']
const oldPath = process.argv[2]
if (oldPath) {
  const fromOld = (path: string) => import(pathToFileURL(resolve(oldPath, path)).href)
  const { parseContentPack: oldParse } = await fromOld('src/content/load.ts')
  const { readContentDir: oldRead } = await fromOld('scripts/lib/read-content.ts')
  const { simulateBattle: oldSim } = await fromOld('src/systems/battle/simulate.ts')
  const oldPack = oldParse(oldRead(resolve(oldPath, 'content')))
  const hash = createHash('sha256')
  for (const kind of ['war', 'league'] as const) {
    for (let seed = 1; seed <= 24; seed++) {
      const { setup, rng } = randomSetup(createRng(seed), content, kind, ordinary, [...ordinary].reverse())
      const before = oldSim(setup, rng, oldPack)
      const after = simulateBattle(setup, rng, content)
      assert.deepEqual(after, before, `${kind} seed ${seed}`)
      hash.update(JSON.stringify(after))
    }
  }
  console.log('48 ordinary logs and final RNG states identical to Phase 11:', hash.digest('hex'))
}

const defenders = side([unit('a', 'snorlax', 9, 3, 85), unit('b', 'snorlax', 10, 3, 85)])
const cast = (tactic: BattleSetup['attacker']['tactic']) => {
  const setup: BattleSetup = { kind: 'war', attacker: side([unit('m', 'mewtwo', 2, 3, 35, 0.1)], tactic), defender: defenders }
  const log = simulateBattle(setup, createRng(1), content).log
  const first = log.events.find(e => e.type === 'use-move' && e.unit === 0)
  assert(first?.type === 'use-move' && first.move === 'psystrike-pw')
  assert.deepEqual(createPlayback(log).at(log.result.ticks + 10).units.map(u => u.hp), log.units.map(u => u.hpEnd))
  return { targets: log.events.filter(e => e.type === 'damage' && e.unit === 0 && e.tick === first.tick).length, shape: first.shape }
}
const aggressive = cast('aggressive')
const preserving = cast('preserve')
assert.deepEqual(aggressive, { targets: 2, shape: 'multi-target' })
assert.deepEqual(preserving, { targets: 1, shape: undefined })
console.log('Psystrike hits two targets normally, one without shape while preserving HP.')

const labPack = { ...content, balance: { ...content.balance, battle: { ...content.balance.battle,
  grids: { ...content.balance.battle.grids, war: { ...content.balance.battle.grids.war!, deployColumns: 6 } } } } }
const tauntSetup: BattleSetup = { kind: 'war', attacker: side([unit('ice', 'regice', 5, 4, 75), unit('other', 'snorlax', 5, 3, 75)]),
  defender: side([unit('m', 'zapdos', 6, 3, 40)]) }
const tauntPack = { ...labPack, legendMoves: { ...labPack.legendMoves, zapdos: labPack.legendMoves.zapdos!.map(m => 'ref' in m ? m : { ...m, cooldownTicks: 3 }) },
  balance: { ...labPack.balance, battle: { ...labPack.balance.battle, damageScale: 0.02 } } }
const tauntLog = simulateBattle(tauntSetup, createRng(1), tauntPack).log
const taunt = tauntLog.events.find(e => e.type === 'status' && e.kind === 'taunt' && e.target === 2)
assert(taunt?.type === 'status')
const recentCast = tauntLog.events.find(e => e.type === 'use-move' && e.move === 'thunder-storm-pw' && e.tick > taunt.tick && e.tick < taunt.untilTick && e.target === 1)
assert(recentCast?.type === 'use-move')
const targets = tauntLog.events.filter(e => e.type === 'damage' && e.unit === 2 && e.tick === recentCast.tick).map(e => 'target' in e ? e.target : -1)
assert.equal(recentCast.target, 1)
assert(targets.includes(1))
console.log('While Regice taunt is still active, Thunder Storm uses Snorlax as its primary target:', targets)

const base = simulateBattle({ kind: 'war', attacker: side([unit('a', 'snorlax', 2, 3)]), defender: side([unit('b', 'snorlax', 9, 3)]) }, createRng(1), content).log
const log: BattleLog = { ...base, units: base.units.map(u => ({ ...u, hpStart: 100, hpEnd: u.unit === 0 ? 60 : 100 })), events: [
  { type: 'status', tick: 1, unit: 1, target: 0, kind: 'debuff', value: -0.2, untilTick: 50 },
  { type: 'damage', tick: 2, unit: 1, target: 0, amount: 40, hpAfter: 60, effectiveness: 1 },
] }
assert.equal(realDamage(log).taken.get(0), 40)
assert.equal(realDamage(log).blocked.get(0), 10)
console.log('An outgoing-only debuff (Scald/Mist Ball) is reported as 10 HP of defense.')
log.events = [
  { type: 'status', tick: 1, unit: 0, target: 0, kind: 'buff', value: -0.2, untilTick: 40 },
  { type: 'status', tick: 2, unit: 0, target: 0, kind: 'buff', value: -0.2, untilTick: 41 },
  { type: 'damage', tick: 3, unit: 1, target: 0, amount: 60, hpAfter: 40, effectiveness: 1 },
]
assert.equal(realDamage(log).blocked.get(0), 40)
console.log('Refreshing the same 20% guard yields 40 reported HP instead of one active 20% guard (~15 HP).')
const holds = [{ tick: 1, unit: 0, move: 'psystrike-pw', full: true, seconds: 1 }]
const held = advance(START, 0.12, 1, holds, 10)
assert(currentHold(held, holds))
const switched = advance(held, 0.05, 4, holds, 10)
assert(currentHold(switched, holds))
assert.equal(switched.tick, 1)
console.log('Changing from 1× to 4× leaves an already active full cut-in holding the battle clock.')


const shadowStudy = (kind: 'delayed' | 'channel') => {
  const setup: BattleSetup = {
    kind: 'war',
    attacker: side([unit('caster', 'mewtwo', 5, 3, 80, 0.001), unit('ally', 'snorlax', 5, 2, 65)]),
    defender: side([unit('enemy', 'snorlax', 6, 3, 70)]),
  }
  const move = { id: 'review-hit', name: 'Review hit', type: 'psychic' as const, class: 'special' as const,
    power: 15, range: 'inf' as const, accuracy: null, shape: { kind: 'target-square' as const, size: 3 },
    ...(kind === 'delayed' ? { delayTicks: 3 } : { channel: { hits: 2, interval: 3 } }),
  }
  return simulateBattle(setup, createRng(2), { ...labPack, legendMoves: { mewtwo: [move] } }).log
}
for (const kind of ['delayed', 'channel'] as const) {
  const events = shadowStudy(kind).events
  const schedule = events.find(e => e.type === kind && e.unit === 0)
  const faint = events.find(e => e.type === 'faint' && e.unit === 0)
  assert(schedule && faint)
  const due = schedule.type === 'delayed' ? schedule.hitTick : schedule.type === 'channel' ? schedule.toTick : -1
  assert(faint.tick < due)
  const hit = events.some(e => e.type === 'damage' && e.unit === 0 && e.tick === due)
  assert.equal(hit, kind === 'delayed')
  console.log(kind, { faint: faint.tick, due, hit })
}


const { battleFactors } = await import('../../../src/ui/battle-factors.ts')
const recovered: BattleLog = {
  ...base,
  units: [
    { ...base.units[0]!, hpStart: 50, hpEnd: 80, species: 'articuno' },
    base.units[1]!,
    { ...base.units[0]!, unit: 2, hpStart: 50, hpEnd: 50, species: 'latias' },
  ],
  events: [
    { tick: 1, type: 'damage', unit: 1, target: 2, amount: 20, hpAfter: 30, effectiveness: 1 },
    { tick: 2, type: 'heal', unit: 0, target: 0, amount: 30, hpAfter: 80 },
    { tick: 2, type: 'heal', unit: 2, target: 2, amount: 20, hpAfter: 50 },
  ],
}
assert.equal(realDamage(recovered).healed.get(0), 30)
assert.match(battleFactors(recovered, 'attacker', content)[0]!, /프리져.*50/)
console.log('Heal totals attribute both healers’ 50 HP to Articuno, which restored only 30 HP.')
