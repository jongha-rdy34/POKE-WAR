import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import sources from '../../content/assets-sources.json'
import { regionMapImage, trainerImage } from '../../src/ui/assets.ts'

const pack = parseContentPack(readContentDir('content'))

describe('original images (SPEC-delta-playtest2 IP)', () => {
  it('every gym leader, elite four member, champion and special boss has an approved-host picture', () => {
    const names = new Set<string>()
    for (const l of Object.values(pack.leagues)) {
      for (const g of l.gyms) { names.add(g.leader); for (const x of Object.values(g.leaderByTrainer ?? {})) names.add(x.leader) }
      for (const e of l.eliteFour) names.add(e.name)
      for (const c of Object.values(l.champions)) names.add(c.name)
    }
    for (const b of pack.bosses) names.add(b.name)
    for (const n of names) expect(trainerImage(n), n).toMatch(/^https:\/\/play\.pokemonshowdown\.com\/sprites\/trainers\/[a-z]+\.png$/)
  })

  it('region maps come from Bulbagarden Archives with a source page', () => {
    for (const r of pack.regions) expect(regionMapImage(r.id), r.id).toMatch(/^https:\/\/archives\.bulbagarden\.net\//)
    for (const v of Object.values(sources.regionMaps)) expect(v.source).toMatch(/^https:\/\/archives\.bulbagarden\.net\/wiki\/File:/)
  })
})
