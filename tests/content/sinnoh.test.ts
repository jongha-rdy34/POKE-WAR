import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { contentFor, restrictContent } from '../../src/content/restrict.ts'
import { advanceMonth, newGame } from '../../src/systems/index.ts'
import { playAiTurn } from '../../src/ai/index.ts'
import { loadGame } from '../../src/systems/save.ts'

const pack = parseContentPack(readContentDir('content'))

describe('phase 14 N1/N2: Sinnoh', () => {
  it('ten nodes, one capital, ports; joined to other regions by sea only, never capital to capital', () => {
    const sinnoh = pack.regions.find(r => r.id === 'sinnoh')!
    expect(sinnoh.nodes).toHaveLength(10)
    expect(sinnoh.nodes.filter(n => n.capital).map(n => n.id)).toEqual(['jubilife-city'])
    const links = pack.connections.filter(e => [e.from, e.to].some(n => pack.nodeIndex[n]?.regionId === 'sinnoh'))
    expect(links.length).toBeGreaterThan(0)
    for (const e of links) {
      expect(e.kind).toBe('sea')
      expect(Object.values(pack.capitals)).not.toContain(e.from)
      expect(Object.values(pack.capitals)).not.toContain(e.to)
    }
  })
  it('a league of 8 gyms, 4 elite four and Cynthia; Sinnoh legends lead uprisings or reward the quest', () => {
    expect(pack.leagues.sinnoh!.gyms).toHaveLength(8)
    expect(pack.leagues.sinnoh!.champions.lucas!.name).toBe('난천')
    // Phase 15 T3: the lake trio lead uprisings; Giratina and Palkia come from trainer quests.
    for (const s of ['uxie', 'mesprit', 'azelf']) expect(pack.legends.uprisingCandidates).toContain(s)
    for (const s of ['giratina', 'palkia', 'dialga', 'arceus']) expect(pack.legends.uprisingCandidates).not.toContain(s)
    // Phase 15: Lucas/Dawn's Creator's Trial (picked rewards), Cynthia's guardian quest (Cyrus then Giratina).
    expect(pack.quests.find(q => q.trainer === 'lucas')!.id).toBe('creator-trial')
    expect(pack.quests.find(q => q.trainer === 'lucas')!.reward).toBeUndefined()
    expect(pack.quests.find(q => q.trainer === 'cynthia')).toMatchObject({ id: 'sinnoh-guardian', reward: 'giratina' })
    expect(pack.bosses.find(b => b.id === 'cyrus')).toMatchObject({ nodeId: 'veilstone-city', then: 'giratina-guardian', levelOffset: 5 })
  })
  it('Gible is wild at Oreburgh; fossils are gifts there', () => {
    expect(pack.encounters['oreburgh-city']!.map(e => e.species)).toEqual(expect.arrayContaining(['gible', 'cranidos', 'shieldon']))
  })
})

describe('phase 14 N8: a save from before Sinnoh keeps its three regions', () => {
  it('the playtest-7 save loads and plays with Kanto, Johto and Hoenn only', () => {
    const raw = JSON.parse(readFileSync('docs/bugs/playtest7-kanto-y3m7.json', 'utf8')) as { status: string; result: unknown; factions: { defeated: boolean }[] }
    raw.status = 'playing'; raw.result = null
    for (const f of raw.factions) f.defeated = false
    let s = loadGame(JSON.stringify(raw), pack)
    const c = contentFor(pack, s)
    expect(c.regions.map(r => r.id).sort()).toEqual(['hoenn', 'johto', 'kanto'])
    expect(Object.keys(c.nodeIndex)).toHaveLength(30)
    expect(c.legends.uprisingCandidates).not.toContain('giratina')
    expect(c.connections.every(e => c.nodeIndex[e.from] && c.nodeIndex[e.to])).toBe(true)
    for (let i = 0; i < 3 && s.status === 'playing'; i++) s = advanceMonth(playAiTurn(s, c), c)
    expect(s.factions).toHaveLength(3)
    expect(s.nodes.some(n => c.nodeIndex[n.id] === undefined)).toBe(false)
  })
  it('a new game has four factions; the full pack is used as is', () => {
    const s = newGame({ seed: 1, playerRegion: 'sinnoh', playerTrainer: 'lucas', gender: 'female', length: 36, starterChoice: 'piplup' }, pack)
    expect(s.factions.map(f => f.id).sort()).toEqual(['hoenn', 'johto', 'kanto', 'sinnoh'])
    expect(contentFor(pack, s)).toBe(pack)
    expect(restrictContent(pack, ['kanto', 'johto', 'hoenn'])).toBe(restrictContent(pack, ['hoenn', 'kanto', 'johto']))
  })
})
