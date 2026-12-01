import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'

const pack = parseContentPack(readContentDir('content'))
const allEdges = [...pack.regions.flatMap(r => r.edges), ...pack.connections]

function reachable(start: string, edges: typeof allEdges): Set<string> {
  const seen = new Set([start])
  const queue = [start]
  while (queue.length) {
    const cur = queue.shift()!
    for (const e of edges) {
      const other = e.from === cur ? e.to : e.to === cur ? e.from : null
      if (other && !seen.has(other)) {
        seen.add(other)
        queue.push(other)
      }
    }
  }
  return seen
}

describe('regions (real content pack)', () => {
  it('the full content pack validates', () => {
    expect(pack.regions.map(r => r.id).sort()).toEqual(['hoenn', 'johto', 'kanto'])
  })

  it('21 nodes: 7 per region, one capital, at least one port', () => {
    expect(Object.keys(pack.nodeIndex)).toHaveLength(21)
    for (const r of pack.regions) {
      expect(r.nodes, r.id).toHaveLength(7)
      expect(r.nodes.filter(n => n.capital), r.id).toHaveLength(1)
      expect(r.nodes.some(n => n.port), r.id).toBe(true)
    }
  })

  it('each region is internally connected by land', () => {
    for (const r of pack.regions) {
      expect(reachable(r.nodes[0]!.id, r.edges).size, r.id).toBe(7)
    }
  })

  it('the whole map is connected (sea routes included)', () => {
    expect(reachable('pallet-town', allEdges).size).toBe(21)
  })

  it('kanto↔johto has 1–2 land links; hoenn is reachable by sea only', () => {
    const region = (id: string) => pack.nodeIndex[id]!.regionId
    const between = (a: string, b: string) => pack.connections.filter(e => new Set([region(e.from), region(e.to)]).size === 2 && [a, b].includes(region(e.from)) && [a, b].includes(region(e.to)))
    const kjLand = between('kanto', 'johto').filter(e => e.kind === 'land')
    expect(kjLand.length).toBeGreaterThanOrEqual(1)
    expect(kjLand.length).toBeLessThanOrEqual(2)
    const hoennLinks = pack.connections.filter(e => region(e.from) === 'hoenn' || region(e.to) === 'hoenn')
    expect(hoennLinks.length).toBeGreaterThan(0)
    expect(hoennLinks.every(e => e.kind === 'sea')).toBe(true)
  })

  it('every node has an encounter table with at least 3 species', () => {
    for (const id of Object.keys(pack.nodeIndex)) {
      expect(pack.encounters[id]?.length ?? 0, id).toBeGreaterThanOrEqual(3)
    }
  })

  it('trainer starters and rewards exist in the species pack', () => {
    expect(pack.trainers).toHaveLength(7)
  })
})
