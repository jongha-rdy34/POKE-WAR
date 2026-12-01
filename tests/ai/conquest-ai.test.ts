import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { playAiTurn } from '../../src/ai/index.ts'
import { parseContentPack } from '../../src/content/load.ts'
import type { GameState } from '../../src/core/types.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { advanceMonth, newGame } from '../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const start = (): GameState => newGame({ seed: 8, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'treecko' }, pack)
const johto = (s: GameState) => s.factions.find(f => f.id === 'johto')!

describe('placeholder conquest AI', () => {
  it('does nothing before the elite four', () => {
    const s = playAiTurn(start(), pack, { league: false })
    expect(johto(s).squads).toEqual([])
  })

  it('after the elite four: forms a squad, marches to the frontier and invades a weaker neighbour', () => {
    let s = start()
    const army = Array.from({ length: 10 }, (_, i) => makePokemon(`j${i}`, 'tyranitar', 80, pack))
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: army, league: { ...f.league, eliteFourCleared: true } } : f)) }
    for (let i = 0; i < 8 && !s.log.some(e => e.type === 'invasion' && e.faction === 'johto'); i++) {
      s = advanceMonth(playAiTurn(s, pack, { league: false }), pack)
    }
    expect(johto(s).squads.length).toBeGreaterThan(0)
    const inv = s.log.find(e => e.type === 'invasion' && e.faction === 'johto')
    expect(inv).toBeDefined()
    expect(s.nodes.some(n => n.regionId !== 'johto' && n.owner === 'johto')).toBe(true)
  })

  it('a full AI-only game ends and is deterministic', () => {
    const play = () => {
      let s: GameState = { ...start(), length: 24 }
      s = { ...s, factions: s.factions.map(f => ({ ...f, controller: 'ai' as const })) }
      while (s.status === 'playing') s = advanceMonth(playAiTurn(s, pack), pack)
      return s
    }
    const a = play()
    expect(a.status).toBe('ended')
    expect(a.result).not.toBeNull()
    expect(play()).toEqual(a)
  }, 30_000)
})
