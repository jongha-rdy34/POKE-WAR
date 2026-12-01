import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { createRng } from '../../../src/core/rng.ts'
import { gymTeam, resolveTeam, spreadLevels, tierFor } from '../../../src/systems/league/teams.ts'

const pack = parseContentPack(readContentDir('content'))
const L = pack.balance.league
const gym = (region: string, id: string) => pack.leagues[region]!.gyms.find(g => g.id === id)!

describe('league content (L1)', () => {
  it('three regions, 8 gyms on their own nodes, 4 elite four, a champion per trainer', () => {
    expect(Object.keys(pack.leagues).sort()).toEqual(['hoenn', 'johto', 'kanto'])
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
