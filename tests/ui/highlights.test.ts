import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import type { GameEvent } from '../../src/core/types.ts'
import { highlights } from '../../src/ui/highlights.ts'

const pack = parseContentPack(readContentDir('content'))

describe('big event modals (playtest-2 E)', () => {
  const log: GameEvent[] = [
    { turn: 1, type: 'gym-cleared', faction: 'kanto', gymId: 'pewter', leader: '웅', badges: 1, auto: false },
    { turn: 1, type: 'gym-cleared', faction: 'johto', gymId: 'violet', leader: '비상', badges: 1, auto: false },
    { turn: 2, type: 'turn-ended' },
    { turn: 3, type: 'became-champion', faction: 'kanto', defeated: '그린' },
    { turn: 3, type: 'legend-claimed', faction: 'kanto', species: 'articuno', via: 'champion' },
    { turn: 4, type: 'uprising-started', kind: 'minor', nodes: ['viridian-city'], legend: null, tension: 40 },
    { turn: 5, type: 'capital-lost', faction: 'kanto', nodeId: 'saffron-city', deadline: 8 },
  ]

  it('own achievements and world events, in order, with the legend sprite', () => {
    const h = highlights(log, 0, 'kanto', pack)
    expect(h.map(x => x.title)).toEqual(['배지 획득', '챔피언 달성', '전설의 포켓몬', '봉기 발생', '수도 함락'])
    expect(h[2]).toMatchObject({ species: 'articuno', tone: 'good', index: 4 })
    expect(h[4]!.text).toContain('3개월')
    expect(h[4]!.countdown).toEqual({ left: 3, total: pack.balance.conquest.capitalRecoveryTurns })
  })

  it('starts after the last acknowledged event', () => {
    expect(highlights(log, 5, 'kanto', pack).map(x => x.index)).toEqual([5, 6])
    expect(highlights(log, log.length, 'kanto', pack)).toEqual([])
  })

  it('an enemy capital the player now holds starts a countdown too (playtest-5 I5)', () => {
    const lost: GameEvent = { turn: 5, type: 'capital-lost', faction: 'johto', nodeId: 'goldenrod-city', deadline: 8 }
    expect(highlights([lost], 0, 'kanto', pack)).toEqual([])
    const h = highlights([lost], 0, 'kanto', pack, { ownerOf: () => 'kanto' })
    expect(h[0]).toMatchObject({ title: '상대 수도 점령', tone: 'good', countdown: { left: 3 } })
  })

  it('the end of the game says won or lost and how (playtest-5 I6)', () => {
    const at = (e: GameEvent, result = null as import('../../src/core/types.ts').GameResult | null) => highlights([e], 0, 'kanto', pack, { result })[0]!.ending
    expect(at({ turn: 9, type: 'game-ended', reason: 'conquest', winner: 'kanto' })).toEqual({ won: true, kind: '정복 승리' })
    expect(at({ turn: 9, type: 'game-ended', reason: 'conquest', winner: 'hoenn' })!.kind).toMatch(/^정복 패배/)
    expect(at({ turn: 9, type: 'game-ended', reason: 'defeat', winner: null })).toEqual({ won: false, kind: '수도 상실 패배' })
    expect(at({ turn: 36, type: 'game-ended', reason: 'length-reached' }, { reason: 'score', winner: 'kanto', scores: {} })).toEqual({ won: true, kind: '기한 점수 승리' })
    expect(at({ turn: 36, type: 'game-ended', reason: 'length-reached' }, { reason: 'score', winner: 'johto', scores: {} })!.kind).toMatch(/^기한 점수 패배/)
  })

  it('taking an enemy capital already lost to a third faction shows the running countdown once (Codex #8-2)', () => {
    const log: GameEvent[] = [
      { turn: 5, type: 'capital-lost', faction: 'johto', nodeId: 'goldenrod-city', deadline: 8 },
      { turn: 6, type: 'node-captured', faction: 'kanto', nodeId: 'goldenrod-city', from: 'hoenn' },
    ]
    const h = highlights(log, 0, 'kanto', pack, { ownerOf: () => 'kanto' })
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ index: 1, title: '상대 수도 점령', countdown: { left: 2 } })
    // Recovered in between: no stale countdown.
    const back: GameEvent[] = [log[0]!, { turn: 6, type: 'capital-recovered', faction: 'johto', nodeId: 'goldenrod-city' }, { ...log[1]!, turn: 7 } as GameEvent]
    expect(highlights(back, 1, 'kanto', pack, { ownerOf: () => 'kanto' })).toEqual([])
  })
})

