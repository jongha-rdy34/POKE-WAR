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
    expect(pack.regions.map(r => r.id).sort()).toEqual(['hoenn', 'johto', 'kanto', 'sinnoh'])
  })

  it('gym cities added (SPEC-start-and-league A1): kanto 9, johto 10, hoenn 11, sinnoh 10 (phase 14 N1); one capital, a port', () => {
    const counts = Object.fromEntries(pack.regions.map(r => [r.id, r.nodes.length]))
    expect(counts).toEqual({ kanto: 9, johto: 10, hoenn: 11, sinnoh: 10 })
    expect(Object.keys(pack.nodeIndex)).toHaveLength(40)
    for (const r of pack.regions) {
      expect(r.nodes.filter(n => n.capital), r.id).toHaveLength(1)
      expect(r.nodes.some(n => n.port), r.id).toBe(true)
    }
  })

  it('each region is connected by its own edges (land + in-region water routes)', () => {
    for (const r of pack.regions) {
      expect(reachable(r.nodes[0]!.id, r.edges).size, r.id).toBe(r.nodes.length)
    }
  })

  it('every node with a land edge reaches the capital by land; islands only by in-region water routes', () => {
    for (const r of pack.regions) {
      const land = r.edges.filter(e => e.kind === 'land')
      const mainland = reachable(pack.capitals[r.id]!, land)
      for (const n of r.nodes) {
        const hasLand = land.some(e => e.from === n.id || e.to === n.id)
        if (hasLand) expect(mainland.has(n.id), `${r.id}: ${n.id}`).toBe(true)
        else expect(r.edges.some(e => e.kind === 'sea' && (e.from === n.id || e.to === n.id)), `${r.id}: ${n.id}`).toBe(true)
      }
    }
  })

  it('the whole map is connected (sea routes included)', () => {
    expect(reachable('pallet-town', allEdges).size).toBe(40)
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

  it('trainer start nodes follow SPEC-start-and-league §1', () => {
    expect(Object.fromEntries(pack.trainers.map(t => [t.id, t.startNodeId]))).toEqual({
      red: 'pallet-town', giovanni: 'saffron-city', ethan: 'new-bark-town', silver: 'cherrygrove-city',
      brendan: 'littleroot-town', maxie: 'lavaridge-town', archie: 'lilycove-city', lucas: 'twinleaf-town', cynthia: 'hearthome-city',
    })
  })
})
