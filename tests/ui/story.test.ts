import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../../src/core/types.ts'
import { createRng } from '../../src/core/rng.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import { playAiTurn } from '../../src/ai/index.ts'
import { advanceMonth, newGame } from '../../src/systems/index.ts'
import { deserialize, serialize } from '../../src/core/serialize.ts'
import { scoreBreakdown, scores } from '../../src/systems/conquest/victory.ts'
import { buildStory } from '../../src/ui/story.ts'
import { miniPack } from '../helpers.ts'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'

const pack = miniPack()
const capital = Object.values(pack.capitals)[0]!

describe('playtest-7 C6: story from the save log', () => {
  it('timeline keeps capital events, replays and the end; levels come from turn-ended', () => {
    const replay = { setup: { kind: 'war' as const, attacker: { faction: 'kanto', commander: null, tactic: 'aggressive' as const, modifiers: { damageDealt: 1, damageTaken: 1 }, units: [] }, defender: { faction: 'johto', commander: null, tactic: 'defensive' as const, modifiers: { damageDealt: 1, damageTaken: 1 }, units: [] } }, rng: createRng(1) }
    const log: GameEvent[] = [
      { turn: 0, type: 'turn-ended', top6: { kanto: 10, johto: 11 } },
      { turn: 1, type: 'invasion', faction: 'kanto', defender: 'johto', nodeId: 'x-not-capital', won: true, champion: false, garrison: false },
      { turn: 2, type: 'invasion', faction: 'johto', defender: 'kanto', nodeId: capital, won: true, champion: false, garrison: false, replay },
      { turn: 2, type: 'capital-lost', faction: 'kanto', nodeId: capital, deadline: 5 },
      { turn: 2, type: 'turn-ended' },
      { turn: 5, type: 'faction-defeated', faction: 'kanto' },
      { turn: 5, type: 'game-ended', reason: 'defeat', winner: null },
    ]
    const story = buildStory(log, 'kanto', pack)
    expect(story.levels).toEqual([{ turn: 0, top6: { kanto: 10, johto: 11 } }])
    expect(story.timeline.map(t => [t.turn, t.tone])).toEqual([[2, 'bad'], [2, 'bad'], [5, 'bad'], [5, 'bad']])
    expect(story.timeline[0]!.replay).toBe(replay)
    expect(story.timeline[0]!.text).toContain('(수도)')
  })

  it('a played game logs monthly levels and replays that fight again exactly; the save round-trips', () => {
    const full = parseContentPack(readContentDir('content'))
    let s = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, full)
    for (let i = 0; i < 36 && s.status !== 'ended'; i++) s = advanceMonth(playAiTurn(s, full), full)
    const story = buildStory(s.log, 'kanto', full)
    expect(story.levels.length).toBeGreaterThan(10)
    const back = deserialize(serialize(s))
    expect(back.log).toEqual(s.log)
    expect(s.log.filter(e => e.type === 'invasion' && e.replay).length).toBeGreaterThan(0)
    for (const e of s.log) {
      if (e.type !== 'invasion' || !e.replay) continue
      expect(simulateBattle(e.replay.setup, e.replay.rng, full).log.result.winner === 'attacker').toBe(e.won)
    }
  }, 120_000) // a full 36-month game with the real map

  it('score breakdown adds up to the score', () => {
    const s = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
    for (const f of s.factions) expect(scoreBreakdown(s, f.id, pack).total).toBe(scores(s, pack)[f.id])
  })
})
