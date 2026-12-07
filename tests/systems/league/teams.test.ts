import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { createRng } from '../../../src/core/rng.ts'
import { gymTeam, resolveTeam, spreadLevels, tierFor } from '../../../src/systems/league/teams.ts'
import { npcUnits } from '../../../src/systems/battle/deploy.ts'
import { rowRole } from '../../../src/systems/battle/formation.ts'

const pack = parseContentPack(readContentDir('content'))
const L = pack.balance.league
const gym = (region: string, id: string) => pack.leagues[region]!.gyms.find(g => g.id === id)!

describe('league content (L1)', () => {
  it('four regions (Sinnoh from phase 14), 8 gyms on their own nodes, 4 elite four, a champion per trainer', () => {
    expect(Object.keys(pack.leagues).sort()).toEqual(['hoenn', 'johto', 'kanto', 'sinnoh'])
    for (const [region, l] of Object.entries(pack.leagues)) {
      expect(l.gyms).toHaveLength(8)
      for (const g of l.gyms) expect(pack.nodeIndex[g.nodeId]!.regionId).toBe(region)
      expect(l.eliteFour).toHaveLength(4)
      for (const t of pack.trainers.filter(t => t.region === region)) expect(l.champions[t.id], t.id).toBeDefined()
    }
    expect(gym('hoenn', 'sootopolis').leader).toBe('아단')
  })

  it('Viridian opens at 7 badges; with Giovanni as the player its leader is Green', () => {
    const v = gym('kanto', 'viridian')
    expect(v.unlockBadges).toBe(7)
    expect(gymTeam(v, 7, 'red', pack.balance).leader).toBe('비주기')
    expect(gymTeam(v, 7, 'giovanni', pack.balance).leader).toBe('그린')
  })
})

describe('gym teams by badge tier (SPEC-start-and-league §3)', () => {
  it('tier boundaries follow balance.league.tiers', () => {
    expect([0, 2, 3, 5, 6, 7].map(b => tierFor(b, pack.balance).id)).toEqual(['early', 'early', 'mid', 'mid', 'late', 'late'])
  })

  it('Misty at 0 / 4 / 7 badges: entry, evolution stage and level follow the tier table', () => {
    const misty = gym('kanto', 'cerulean')
    const t0 = gymTeam(misty, 0, 'red', pack.balance)
    const t4 = gymTeam(misty, 4, 'red', pack.balance)
    const t7 = gymTeam(misty, 7, 'red', pack.balance)
    expect(t0.members.map(m => m.species)).toEqual(['staryu', 'psyduck'])
    expect(t4.members.map(m => m.species)).toEqual(['golduck', 'starmie', 'togetic'])
    expect(t7.members.map(m => m.species)).toEqual(['golduck', 'starmie', 'togekiss', 'vaporeon'])
    for (const [team, tier] of [[t0, L.tiers[0]!], [t4, L.tiers[1]!], [t7, L.tiers[2]!]] as const) {
      for (const m of team.members) {
        expect(m.level).toBeGreaterThanOrEqual(tier.levels[0])
        expect(m.level).toBeLessThanOrEqual(tier.levels[1])
      }
      expect(team.members.at(-1)!.level).toBe(tier.levels[1])
    }
  })

  it('a gym without the requested tier uses the nearest one (Viridian is late-only)', () => {
    expect(gymTeam(gym('kanto', 'viridian'), 0, 'red', pack.balance).members).toHaveLength(6)
  })

  it('spreadLevels spaces levels from low to high', () => {
    expect(spreadLevels([12, 18], 1)).toEqual([18])
    expect(spreadLevels([12, 18], 3)).toEqual([12, 15, 18])
  })
})

describe('elite four and champion entries', () => {
  it('silver run champion (SPEC-delta-exp-gender §3): six fixed members with a shiny gyarados', () => {
    const t = resolveTeam(pack.leagues.johto!.champions.silver!.team, createRng(1), null)
    expect(t.species).toEqual(['typhlosion', 'ampharos', 'azumarill', 'tyranitar', 'gyarados', 'donphan'])
    expect(t.shiny).toEqual([false, false, false, false, true, false])
    expect(pack.species.gyarados!.sprites.frontShiny).toMatch(/shiny\/130\.png$/)
  })

  it('oneOf picks deterministically from the seed; counterStarter answers the player starter', () => {
    const oneOf = [{ oneOf: ['meganium', 'typhlosion', 'feraligatr'] }]
    const a = resolveTeam(oneOf, createRng(1), null)
    expect(['meganium', 'typhlosion', 'feraligatr']).toContain(a.species[0])
    expect(resolveTeam(oneOf, createRng(1), null).species).toEqual(a.species)
    const green = pack.leagues.kanto!.champions.red!.team
    expect(resolveTeam(green, createRng(1), 'charmander').species.at(-1)).toBe('blastoise')
    expect(resolveTeam(green, createRng(1), 'bulbasaur').species.at(-1)).toBe('charizard')
    expect(resolveTeam(green, createRng(1), null).species).toHaveLength(5) // no starter → slot dropped
  })
})

describe('fixed NPC formations (P5R R6)', () => {
  const g = pack.balance.battle.grids.league!
  const colOf = (x: number) => g.width - 1 - x // defender: 0 = back edge

  it('row roles: front assault, back rear; mid melee skirmishers assault, mid ranged support hold', () => {
    expect(rowRole('front', 'snorlax', pack)).toBe('assault')
    expect(rowRole('back', 'alakazam', pack)).toBe('rear')
    expect(rowRole('mid', 'scyther', pack)).toBe('assault')
    expect(rowRole('mid', 'espeon', pack)).toBe('hold')
  })

  it('league grid: 3 deploy columns, same 6-column gap as the war grid', () => {
    const war = pack.balance.battle.grids.war!
    expect(g.deployColumns).toBe(3)
    expect(g.width - 2 * g.deployColumns).toBe(war.width - 2 * war.deployColumns)
  })

  it('special bosses: final teams, every member has a row, two or more in front', () => {
    const teams = Object.fromEntries(pack.bosses.map(b => [b.id, b.team.map(e => (typeof e === 'object' && 'species' in e ? `${e.row}:${e.species}` : '?'))]))
    expect(teams.red).toEqual(['front:snorlax', 'front:blastoise', 'mid:venusaur', 'back:pikachu-partner', 'back:espeon', 'back:charizard'])
    expect(teams.giovanni).toEqual(['front:rhyperior', 'front:nidoking', 'mid:persian', 'mid:dugtrio', 'mid:honchkrow', 'back:nidoqueen'])
    expect(teams.maxie).toEqual(['front:aggron', 'front:torkoal', 'mid:crobat', 'mid:mightyena', 'back:magmortar', 'back:camerupt'])
    expect(teams.archie).toEqual(['front:walrein', 'front:mightyena', 'mid:sharpedo', 'mid:crobat', 'back:kingdra', 'back:pelipper'])
  })

  it('npcUnits puts each boss member on its row (front = deploy front, back = back edge)', () => {
    for (const b of pack.bosses) {
      const team = resolveTeam(b.team, createRng(1), null)
      const units = npcUnits(team.members.map(m => ({ ...m, level: 60 })), 'defender', 'league', b.id, pack)
      const want = { back: 0, mid: 1, front: 2 }
      units.forEach((u, i) => {
        const row = team.members[i]!.row!
        expect(colOf(u.cell.x), `${b.id} ${u.species}`).toBe(want[row])
        // The row sets the role (balance.battle.formationRoles; head decision: mid splits by reach).
        expect(u.role, `${b.id} ${u.species}`).toBe(rowRole(row, u.species, pack))
      })
      expect(new Set(units.map(u => `${u.cell.x},${u.cell.y}`)).size).toBe(units.length)
    }
  })

  it('rows and exact y on any entry kind; unplaced members fill free cells from the back', () => {
    const team = resolveTeam([{ species: 'snorlax', row: 'front', y: 4 }, { oneOf: ['espeon'], row: 'back' }, 'rattata', { species: 'gyarados', shiny: true }], createRng(1), null)
    expect(team.members.map(m => [m.species, m.row, m.y, m.shiny])).toEqual([['snorlax', 'front', 4, false], ['espeon', 'back', undefined, false], ['rattata', undefined, undefined, false], ['gyarados', undefined, undefined, true]])
    const units = npcUnits(team.members.map(m => ({ ...m, level: 30 })), 'attacker', 'league', 't', pack)
    expect(units.map(u => u.cell)).toEqual([{ x: 2, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }])
    expect(units[3]!.shiny).toBe(true)
  })

  it('content rejects unknown keys and rows on team entries', () => {
    const raw = readContentDir('content')
    const bad = { ...raw, bosses: [{ id: 'x', name: 'x', team: [{ species: 'snorlax', row: 'center' }] }] }
    expect(() => parseContentPack(bad)).toThrow()
  })
})
