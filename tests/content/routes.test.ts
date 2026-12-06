import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { ContentError, parseContentPack } from '../../src/content/load.ts'

// playtest-7 C7: no route joins two capitals directly — a permanent content rule (Sinnoh too).
describe('routes between capitals (playtest-7 C7)', () => {
  const raw = readContentDir('content')
  const pack = parseContentPack(raw)

  it('the shipped map has none; Kanto–Johto meet only at Viridian–New Bark (land) and Vermilion–Olivine (sea)', () => {
    const caps = new Set(Object.values(pack.capitals))
    for (const e of pack.connections) expect(caps.has(e.from) && caps.has(e.to), `${e.from}–${e.to}`).toBe(false)
    for (const r of pack.regions) for (const e of r.edges) expect(caps.has(e.from) && caps.has(e.to), `${e.from}–${e.to}`).toBe(false)
    const kj = pack.connections.filter(e => [e.from, e.to].every(n => ['kanto', 'johto'].includes(pack.nodeIndex[n]!.regionId)))
    expect(kj.map(e => `${e.from}–${e.to}:${e.kind}`).sort()).toEqual(['vermilion-city–olivine-city:sea', 'viridian-city–new-bark-town:land'])
  })

  it('content that joins two capitals is refused', () => {
    const bad = { ...raw, connections: [...(raw.connections as unknown[]), { from: 'saffron-city', to: 'goldenrod-city', kind: 'land' }] }
    expect(() => parseContentPack(bad)).toThrow(ContentError)
    try { parseContentPack(bad) } catch (e) { expect((e as ContentError).issues.join('\n')).toMatch(/must not join two capitals/) }
  })
})

describe('old saves after the route removal (playtest-7 C7)', () => {
  it('the playtest-7 save loads and plays on; land moves finish within a month, so no squad is left on the removed route', async () => {
    const { readFileSync } = await import('node:fs')
    const { readSave } = await import('../../src/persistence/saves.ts')
    const { advanceMonth } = await import('../../src/systems/index.ts')
    const pack = parseContentPack(readContentDir('content'))
    const r = readSave(readFileSync('docs/bugs/playtest7-kanto-y3m7.json', 'utf8'), pack)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    // Only sea voyages are in flight across months, and every one runs on a sea link.
    for (const f of r.state.factions) for (const q of f.squads) if (q.voyage) expect(pack.connections.some(e => e.kind === 'sea' && [e.from, e.to].includes(q.nodeId))).toBe(true)
    if (r.state.status !== 'ended') expect(() => advanceMonth(r.state, pack)).not.toThrow()
  })
})
