import { describe, expect, it } from 'vitest'
import { ContentError, parseContentPack, type RawContentPack } from '../../src/content/load.ts'
import { readContentDir } from '../../scripts/lib/read-content.ts'

const MINI = 'tests/fixtures/mini-pack'
const fresh = (): RawContentPack => structuredClone(readContentDir(MINI))

function errorOf(fn: () => unknown): ContentError {
  try {
    fn()
  } catch (e) {
    if (e instanceof ContentError) return e
    throw e
  }
  throw new Error('expected ContentError')
}

describe('content loader', () => {
  it('mini pack (2 regions, 10 species, 10 moves) validates', () => {
    const pack = parseContentPack(fresh())
    expect(pack.regions).toHaveLength(2)
    expect(Object.keys(pack.species)).toHaveLength(10)
    expect(Object.keys(pack.moves)).toHaveLength(10)
    expect(pack.nodeIndex['viridian-city']?.regionId).toBe('kanto')
    expect(pack.capitals).toEqual({ kanto: 'viridian-city', johto: 'cherrygrove-city' })
  })

  it('reports the exact field path for schema errors', () => {
    const raw = fresh()
    ;(raw.species as { captureRate: unknown }[])[2]!.captureRate = 999
    const err = errorOf(() => parseContentPack(raw))
    expect(err.issues.join('\n')).toMatch(/species\[2\]\.captureRate/)
  })

  it('rejects a region without exactly one capital', () => {
    const raw = fresh()
    const kanto = raw.regions[0] as { nodes: { capital: boolean }[] }
    kanto.nodes[0]!.capital = true
    expect(errorOf(() => parseContentPack(raw)).issues.join('\n')).toMatch(/regions\[0\].*capital/)
  })

  it('rejects a region without a port', () => {
    const raw = fresh()
    const johto = raw.regions[1] as { nodes: { port: boolean }[] }
    for (const n of johto.nodes) n.port = false
    expect(errorOf(() => parseContentPack(raw)).issues.join('\n')).toMatch(/regions\[1\].*port/)
  })

  it('rejects dangling references (edges, encounters, starters, moves)', () => {
    const raw = fresh()
    ;(raw.connections as { to: string }[])[0]!.to = 'nowhere'
    ;(raw.encounters as Record<string, { species: string }[]>)['pallet-town']![0]!.species = 'missingno'
    ;(raw.trainers[0] as { starters: { fixed: string[] } }).starters.fixed = ['mew']
    ;(raw.movesByType as Record<string, { special: string[] }>).fire!.special[0] = 'splash'
    const text = errorOf(() => parseContentPack(raw)).issues.join('\n')
    expect(text).toMatch(/connections\[0\]\.to.*nowhere/)
    expect(text).toMatch(/encounters\.pallet-town\[0\]\.species.*missingno/)
    expect(text).toMatch(/trainers\[0\]\.starters.*mew/)
    expect(text).toMatch(/movesByType\.fire\.special\[0\].*splash/)
  })

  it('requires an encounter table for every node', () => {
    const raw = fresh()
    delete (raw.encounters as Record<string, unknown>)['route-22']
    expect(errorOf(() => parseContentPack(raw)).issues.join('\n')).toMatch(/encounters.*route-22/)
  })
})

describe('real content files (schema only until species/regions are generated)', () => {
  it('trainer drafts and balance validate', async () => {
    const { Trainer, Balance, ResourceDef } = await import('../../src/content/schema.ts')
    const { readdirSync, readFileSync } = await import('node:fs')
    const files = readdirSync('content/trainers')
    expect(files).toHaveLength(9) // phase 15: Lucas/Dawn and Cynthia for Sinnoh
    for (const f of files) Trainer.parse(JSON.parse(readFileSync(`content/trainers/${f}`, 'utf8')))
    Balance.parse(JSON.parse(readFileSync('content/balance.json', 'utf8')))
    ResourceDef.array().parse(JSON.parse(readFileSync('content/resources.json', 'utf8')))
  })
})
