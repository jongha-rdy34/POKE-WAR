import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import sources from '../../content/assets-sources.json'

const pack = parseContentPack(readContentDir('content'))
const png = (file: string) => readFileSync(`public/${file}`).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

describe('bundled original images (SPEC-delta-playtest3 D6)', () => {
  it('every gym leader, elite four member, champion and special boss has a bundled PNG with its source', () => {
    const names = new Set<string>()
    for (const l of Object.values(pack.leagues)) {
      for (const g of l.gyms) { names.add(g.leader); for (const x of Object.values(g.leaderByTrainer ?? {})) names.add(x.leader) }
      for (const e of l.eliteFour) names.add(e.name)
      for (const c of Object.values(l.champions)) names.add(c.name)
    }
    // Legend forces (phase 15: Giratina, the Creator's force) are pokemon, not trainers.
    for (const b of pack.bosses) if (!b.team.every(m => { const sp = typeof m === 'string' ? m : 'species' in m ? m.species : ''; return pack.species[sp]?.isLegendary || pack.species[sp]?.isMythical })) names.add(b.name)
    const t = sources.trainers as Record<string, { file: string; source: string }>
    for (const n of names) {
      expect(t[n], n).toBeDefined()
      expect(existsSync(`public/${t[n]!.file}`), t[n]!.file).toBe(true)
      expect(png(t[n]!.file), t[n]!.file).toBe(true)
      expect(t[n]!.source).toMatch(/^https:\/\/play\.pokemonshowdown\.com\/sprites\/trainers\/[a-z0-9-]+\.png$/)
    }
  })

  it('the player trainers (both genders) have pictures; no bundled file is left unused', () => {
    const t = sources.trainers as Record<string, { file: string }>
    for (const tr of pack.trainers) for (const n of tr.names ? [tr.names.male, tr.names.female] : [tr.name]) expect(t[n], n).toBeDefined()
    const used = new Set([...Object.values(t).map(v => v.file), ...Object.values(sources.types).map(v => v.file), ...(Object.values(sources.regionMaps) as { file: string }[]).map(v => v.file), ...Object.values(sources.legends).map(v => v.file), ...Object.values(sources.art).map(v => v.file)])
    for (const dir of ['trainers', 'types', 'maps', 'legends', 'art']) for (const f of readdirSync(`public/assets/${dir}`)) expect(used.has(`assets/${dir}/${f}`), f).toBe(true)
  })

  it('all 18 type icons are bundled PNGs', () => {
    const types = sources.types as Record<string, { file: string }>
    expect(Object.keys(types)).toHaveLength(18)
    for (const v of Object.values(types)) expect(png(v.file), v.file).toBe(true)
  })

  it('the region maps are bundled PNGs (Sinnoh: a JPEG from the user) with their source page (playtest-4 U6, phase 15 M1)', () => {
    const jpeg = (file: string) => readFileSync(`public/${file}`).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    expect(Object.keys(sources.regionMaps).sort()).toEqual(['hoenn', 'johto', 'kanto', 'sinnoh'])
    for (const v of Object.values(sources.regionMaps) as { file: string; source: string }[]) {
      expect(png(v.file) || jpeg(v.file), v.file).toBe(true)
      expect(v.source).toMatch(/^https:\/\/archives\.bulbagarden\.net\/wiki\/File:/)
    }
  })

  it('each region card has its animated super legends as bundled GIFs (playtest-5 T2)', () => {
    const legends = sources.legends as Record<string, { region: string; file: string; source: string }>
    const byRegion = (r: string) => Object.entries(legends).filter(([, v]) => v.region === r).map(([k]) => k).sort()
    expect(byRegion('kanto')).toEqual(['mewtwo'])
    expect(byRegion('johto')).toEqual(['ho-oh', 'lugia'])
    expect(byRegion('hoenn')).toEqual(['groudon', 'kyogre', 'rayquaza'])
    for (const [sp, v] of Object.entries(legends)) {
      expect(pack.species[sp], sp).toBeDefined()
      expect(readFileSync(`public/${v.file}`).subarray(0, 6).toString('latin1'), v.file).toBe('GIF89a')
      expect(v.source).toMatch(/^https:\/\/play\.pokemonshowdown\.com\/sprites\/ani\/[a-z]+\.gif$/)
    }
  })

  it('the ten super legends (Arceus from phase 15) have bundled official artwork for cut-ins (phase 12 L1)', () => {
    const art = sources.art as Record<string, { file: string; source: string }>
    expect(Object.keys(art).sort()).toEqual(['arceus', 'dialga', 'giratina', 'groudon', 'ho-oh', 'kyogre', 'lugia', 'mewtwo', 'palkia', 'rayquaza'])
    for (const [sp, v] of Object.entries(art)) {
      expect(pack.species[sp], sp).toBeDefined()
      expect(png(v.file), v.file).toBe(true)
      expect(v.source).toMatch(/^https:\/\/raw\.githubusercontent\.com\/PokeAPI\/sprites\/master\/sprites\/pokemon\/other\/official-artwork\/\d+\.png$/)
    }
  })

  it('presentation tiers name real species: 14 legends and 9 super legends (design 10 A-1)', async () => {
    const pres = (await import('../../content/presentation.json')).default as { tiers: Record<string, string>; moves: Record<string, unknown> }
    for (const sp of Object.keys(pres.tiers)) expect(pack.species[sp], sp).toBeDefined()
    expect(Object.values(pres.tiers).filter(t => t === 'legend')).toHaveLength(14)
    expect(Object.entries(pres.tiers).filter(([, t]) => t === 'box').map(([k]) => k).sort()).toEqual(Object.keys(sources.art).sort())
  })
})

