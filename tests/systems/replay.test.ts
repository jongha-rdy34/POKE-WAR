import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { serialize } from '../../src/core/serialize.ts'
import type { BattleReplay, GameEvent, GameState } from '../../src/core/types.ts'
import { playAiTurn } from '../../src/ai/index.ts'
import { advanceMonth, newGame } from '../../src/systems/index.ts'
import { loadGame } from '../../src/systems/save.ts'
import { replayCheck } from '../../src/systems/battle/replay.ts'
import { uiReducer } from '../../src/ui/store.ts'

const pack = parseContentPack(readContentDir('content'))
let game: GameState = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
while (game.status !== 'ended' && !game.log.some(e => e.type === 'invasion' && e.replay)) game = advanceMonth(playAiTurn(game, pack), pack)
type Inv = Extract<GameEvent, { type: 'invasion' }>
const first = () => game.log.find(e => e.type === 'invasion' && e.replay) as Inv
const tamper = (f: (r: BattleReplay) => void): string => {
  const raw = JSON.parse(serialize(game)) as GameState
  f((raw.log.find(e => e.type === 'invasion' && e.replay) as Inv).replay!)
  return JSON.stringify(raw)
}

describe('Codex #10 I1: a tampered replay is dropped on load, never crashes the app', () => {
  const cases: [string, (r: BattleReplay) => void][] = [
    ['unknown species', r => { r.setup.attacker.units[0]!.species = 'missingno' }],
    ['cell off the grid', r => { r.setup.attacker.units[0]!.cell = { x: 50, y: 0 } }],
    ['two on one cell', r => { if (r.setup.attacker.units[1]) r.setup.attacker.units[1].cell = r.setup.attacker.units[0]!.cell; else r.setup.attacker.units.push({ ...r.setup.attacker.units[0]! }) }],
    ['no HP', r => { r.setup.attacker.units[0]!.hp = 0 }],
    ['no attackers', r => { r.setup.attacker.units = [] }],
    ['too many', r => { r.setup.defender.units = Array.from({ length: 30 }, () => r.setup.defender.units[0]!) }],
    ['huge modifier', r => { r.setup.attacker.modifiers.damageDealt = 100 }],
    ['league kind', r => { r.setup.kind = 'league' }],
  ]
  for (const [name, f] of cases) {
    it(name, () => {
      const notes: string[] = []
      const s = loadGame(tamper(f), pack, notes)
      expect(s.log.filter(e => e.type === 'invasion' && e.replay)).toHaveLength(game.log.filter(e => e.type === 'invasion' && e.replay).length - 1)
      expect(notes.join(' ')).toMatch(/다시보기 1개/)
    })
  }
  it('the reducer refuses a bad replay with a notice instead of throwing', () => {
    const bad = { ...first().replay!, setup: { ...first().replay!.setup, attacker: { ...first().replay!.setup.attacker, units: [] } } }
    const next = uiReducer(pack)({ screen: 'map', game }, { type: 'replay', replay: bad })
    expect(next).toMatchObject({ screen: 'map', notice: expect.stringContaining('다시 볼 수 없') })
  })
})

describe('Codex #10 I2 / R10: the replay keeps the original result and says when it differs', () => {
  it('a new replay stores winner, ticks and a log digest that a re-run matches', () => {
    const r = first().replay!
    expect(r.result).toMatchObject({ winner: first().won ? 'attacker' : 'defender' })
    expect(replayCheck(r, pack)).toMatchObject({ ok: true, same: true })
  })
  it('a different recorded result is reported as not the same', () => {
    const r = first().replay!
    const flipped = { ...r, result: { ...r.result!, winner: r.result!.winner === 'attacker' ? 'defender' as const : 'attacker' as const } }
    expect(replayCheck(flipped, pack)).toMatchObject({ ok: true, same: false })
    const next = uiReducer(pack)({ screen: 'map', game }, { type: 'replay', replay: flipped })
    expect(next).toMatchObject({ screen: 'battle', battle: { replay: true, replayDiffers: true } })
  })
})
