import { describe, expect, it } from 'vitest'
import { defenseStats } from '../scripts/lib/ai-report.ts'
import type { GameEvent, GameState } from '../src/core/types.ts'

const state = (log: GameEvent[]) => ({ log } as unknown as GameState)

describe('D2 defence metrics (Codex #6-4)', () => {
  it('a node that changes hands twice in one month counts one retake, in log order', () => {
    const log: GameEvent[] = [
      { turn: 5, type: 'node-captured', faction: 'kanto', nodeId: 'a', from: 'johto' },
      { turn: 5, type: 'node-captured', faction: 'johto', nodeId: 'a', from: 'kanto' },
    ]
    // Johto lost "a" then retook it: 2 losses (one each), 1 retake (Johto's); Kanto's loss has no retake after it.
    expect(defenseStats(state(log))).toMatchObject({ lost: 2, retaken: 1 })
  })

  it('capital loss links to its recovery or fall with the months in between', () => {
    const log: GameEvent[] = [
      { turn: 3, type: 'capital-lost', faction: 'kanto', nodeId: 'saffron-city', deadline: 6 },
      { turn: 5, type: 'capital-recovered', faction: 'kanto', nodeId: 'saffron-city' },
      { turn: 8, type: 'capital-lost', faction: 'kanto', nodeId: 'saffron-city', deadline: 11 },
      { turn: 11, type: 'faction-defeated', faction: 'kanto' },
    ]
    expect(defenseStats(state(log))).toMatchObject({ capitalsLost: 2, capitalsRecovered: 1, capitalsFallen: 1, capitalMonths: [2, 3] })
  })
})
