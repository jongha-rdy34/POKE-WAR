import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import type { GameEvent, GameState } from '../../src/core/types.ts'
import { newGame } from '../../src/systems/index.ts'
import { newsItems, newsText } from '../../src/ui/news.ts'

const pack = parseContentPack(readContentDir('content'))
const base = (): GameState => newGame({ seed: 2, playerRegion: 'kanto', playerTrainer: 'giovanni', gender: 'male', length: 36 }, pack)
const withLog = (s: GameState, events: GameEvent[]): GameState => ({ ...s, log: [...s.log, ...events] })

describe('소식지 (C4)', () => {
  it('shows own events and public events of others, not private events of others', () => {
    const s = withLog(base(), [
      { turn: 0, type: 'capture-succeeded', faction: 'kanto', species: 'pidgey', level: 3, pokemonId: 'pk-9' },
      { turn: 0, type: 'capture-succeeded', faction: 'johto', species: 'sentret', level: 3, pokemonId: 'pk-10' },
      { turn: 0, type: 'gym-cleared', faction: 'johto', gymId: 'violet', leader: '비상', badges: 1, auto: false },
      { turn: 0, type: 'invasion', faction: 'hoenn', defender: 'kanto', nodeId: 'vermilion-city', won: true, champion: false, garrison: true },
    ])
    const items = newsItems(s, pack)
    const texts = items.map(i => i.text)
    expect(texts.some(t => t.includes('구구'))).toBe(true)
    expect(texts.some(t => t.includes('센트렛'))).toBe(false)
    expect(texts.some(t => t.includes('비상'))).toBe(true)
    const inv = items.find(i => i.text.includes('침공'))!
    expect(inv.mine).toBe(true) // we were the defender
    expect(inv.text).toMatch(/비챔피언 침공/)
  })

  it('lists newest first and only the last 3 months', () => {
    let s = base()
    s = { ...withLog(s, [
      { turn: 0, type: 'elite-four-cleared', faction: 'johto' },
      { turn: 4, type: 'became-champion', faction: 'johto', defeated: '목호' },
      { turn: 5, type: 'capital-lost', faction: 'kanto', nodeId: 'saffron-city', deadline: 8 },
    ]), turn: 5 }
    const items = newsItems(s, pack)
    expect(items[0]!.text).toMatch(/수도 노랑시티 함락! 9턴 말까지/)
    expect(items.some(i => i.text.includes('사천왕 통과'))).toBe(false)
  })

  it('every conquest event has a Korean sentence', () => {
    const events: GameEvent[] = [
      { turn: 0, type: 'node-captured', faction: 'kanto', nodeId: 'new-bark-town', from: 'johto' },
      { turn: 0, type: 'capital-recovered', faction: 'kanto', nodeId: 'saffron-city' },
      { turn: 0, type: 'faction-defeated', faction: 'johto' },
      { turn: 0, type: 'squad-sailed', faction: 'kanto', squadId: 'sq-kanto-1', from: 'vermilion-city', to: 'olivine-city', arriveTurn: 1 },
      { turn: 0, type: 'game-ended', reason: 'conquest', winner: 'kanto' },
      { turn: 0, type: 'rebellion-started', faction: 'kanto', region: 'kanto', nodeId: 'pewter-city', group: 'team-rocket', defected: false },
      { turn: 0, type: 'rebellion-suppressed', faction: 'kanto', nodeId: 'pewter-city', group: 'team-rocket', against: 'kanto' },
      { turn: 0, type: 'uprising-started', kind: 'great', nodes: ['viridian-city'], legend: 'articuno', tension: 76 },
      { turn: 0, type: 'uprising-ended', faction: 'kanto', tension: 51 },
      { turn: 0, type: 'legend-claimed', faction: 'kanto', species: 'articuno', via: 'great-uprising' },
      { turn: 0, type: 'hideouts-appeared', faction: 'kanto', group: 'team-rocket', nodes: ['saffron-city'] },
      { turn: 0, type: 'boss-appeared', faction: 'johto', boss: 'red', nodeId: 'new-bark-town' },
      { turn: 0, type: 'boss-defeated', faction: 'hoenn', boss: 'archie', item: 'red-orb' },
      { turn: 0, type: 'quest-completed', faction: 'johto', quest: 'silver-champion', reward: 'ho-oh', substitute: false },
    ]
    for (const e of events) expect(newsText(e, pack)).toMatch(/[가-힣]/)
    expect(newsText(events.at(-9)!, pack)).toMatch(/로켓단이\(가\) 회색시티를 점거했다/)
    expect(newsText(events.at(-7)!, pack)).toMatch(/대봉기! 전설 프리져/)
    expect(newsText(events.at(-1)!, pack)).toMatch(/퀘스트 완료! 보상 칠색조/)
  })
})
