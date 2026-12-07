import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack, withGifts } from '../../src/content/load.ts'
import gifts from '../../content/gift-encounters.json'
import { issueCommand, newGame } from '../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const share = (node: string, species: string) => {
  const t = pack.encounters[node]!
  return t.find(e => e.species === species)!.weight / t.reduce((s, e) => s + e.weight, 0)
}

describe('playtest-7 C1 decision: gifts, fossils and the three missing wild species', () => {
  it('each gift takes giftEncounterPercent of its node table; its level follows the faction (R10)', () => {
    for (const [node, list] of Object.entries(gifts.nodes)) for (const g of list) {
      expect(share(node, g.species), `${node} ${g.species}`).toBeCloseTo(pack.balance.capture.giftEncounterPercent / 100, 3)
      expect(g.originalLevel).toMatch(/^Lv\d+(–\d+)?$/) // a record of the original level, not used for the wild level
    }
  })

  it('feebas, murkrow and houndour are wild again; starters and babies stay out', () => {
    const wild = new Set(Object.values(pack.encounters).flat().map(e => e.species))
    // Sinnoh decision (2026-12-07): babies wild in the original games are in; Kanto/Johto/Hoenn have none wild.
    const oldWild = new Set(Object.entries(pack.encounters).filter(([n]) => pack.nodeIndex[n]!.regionId !== 'sinnoh').flatMap(([, t]) => t.map(e => e.species)))
    for (const s of ['feebas', 'murkrow', 'houndour', 'lapras', 'beldum', 'aerodactyl', 'unown']) expect(wild.has(s), s).toBe(true)
    // R10: the babies Azurill, Wynaut and Tyrogue are not gifts either.
    for (const s of ['bulbasaur', 'charmander', 'squirtle', 'chikorita', 'cyndaquil', 'totodile', 'treecko', 'torchic', 'mudkip', 'pichu', 'cleffa', 'igglybuff', 'togepi', 'smoochum', 'elekid', 'magby', 'azurill', 'wynaut', 'tyrogue']) {
      const pool = ['bulbasaur', 'charmander', 'squirtle', 'chikorita', 'cyndaquil', 'totodile', 'treecko', 'torchic', 'mudkip'].includes(s) ? wild : oldWild
      expect(pool.has(s), s).toBe(false)
    }
  })

  it('a species already wild at the node keeps its wild entry', () => {
    const out = withGifts({ n: [{ species: 'a', minLevel: 3, maxLevel: 4, weight: 99 }] }, { nodes: { n: [{ species: 'a', originalLevel: 'Lv5', source: '' }, { species: 'b', originalLevel: 'Lv5', source: '' }] } }, 1)
    expect(out.n).toEqual([{ species: 'a', minLevel: 3, maxLevel: 4, weight: 99 }, { species: 'b', minLevel: 1, maxLevel: 100, weight: 1 }])
  })

  it('gift species can be wanted at their node', () => {
    const s0 = newGame({ seed: 1, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'treecko' }, pack)
    const node = 'mossdeep-city'
    // Make it the home node so it is open without clearing its gym.
    const s = { ...s0, nodes: s0.nodes.map(n => (n.id === node ? { ...n, owner: 'hoenn' } : n)), factions: s0.factions.map(f => (f.id === 'hoenn' ? { ...f, homeNodeId: node } : f)) }
    const g = 'beldum'
    const after = issueCommand(s, { type: 'set-wanted', faction: 'hoenn', nodeId: node, species: [g] }, pack)
    expect(after.log.at(-1)).toMatchObject({ type: 'command-accepted' })
  })
})
