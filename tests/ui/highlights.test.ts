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
    expect(h[4]!.text).toContain('3턴')
  })

  it('starts after the last acknowledged event', () => {
    expect(highlights(log, 5, 'kanto', pack).map(x => x.index)).toEqual([5, 6])
    expect(highlights(log, log.length, 'kanto', pack)).toEqual([])
  })
})
