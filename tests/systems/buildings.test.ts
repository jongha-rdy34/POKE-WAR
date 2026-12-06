import { describe, expect, it } from 'vitest'
import { createGame } from '../../src/core/create-game.ts'
import { deserialize, serialize } from '../../src/core/serialize.ts'
import type { GameState } from '../../src/core/types.ts'
import { buildingEffect, buildingYield } from '../../src/systems/economy/buildings.ts'
import { issueCommand } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const B = pack.balance.buildings
const start = () => createGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36 }, pack)
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const withKanto = (s: GameState, patch: Partial<ReturnType<typeof kanto>>): GameState => ({
  ...s, factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, ...patch } : f)),
})
const rich = (s: GameState) => withKanto(s, { resources: { ...kanto(s).resources, pokedollar: 1_000_000 } })
const upgrade = (s: GameState, building: string) => issueCommand(s, { type: 'upgrade-building', faction: 'kanto', building }, pack)
const lastReason = (s: GameState) => {
  const e = s.log.at(-1)
  return e?.type === 'command-rejected' ? e.reason : null
}

describe('buildings', () => {
  it('content defines 7 buildings, each with balance data', () => {
    expect(pack.buildings.map(b => b.id).sort()).toEqual(
      ['berry-farm', 'defense', 'exchange', 'friendly-shop', 'pokemon-center', 'research-lab', 'training-ground'],
    )
  })

  it('builds level 1 at the home node and pays the cost', () => {
    const s = upgrade(start(), 'pokemon-center')
    expect(kanto(s).buildings['pokemon-center']).toBe(1)
    const cost = B['pokemon-center']!.costs[0]!
    expect(kanto(s).resources.pokedollar).toBe(kanto(start()).resources.pokedollar! - cost.pokedollar!)
    expect(s.log.at(-1)).toMatchObject({ type: 'building-upgraded', faction: 'kanto', building: 'pokemon-center', level: 1 })
  })

  it('rejects a building locked by badge count', () => {
    const s = upgrade(rich(start()), 'research-lab')
    expect(lastReason(s)).toMatch(/badge/)
    expect(kanto(s).buildings['research-lab'] ?? 0).toBe(0)
    const unlocked = upgrade(withKanto(rich(start()), { badges: B['research-lab']!.unlockBadges }), 'research-lab')
    expect(kanto(unlocked).buildings['research-lab']).toBe(1)
  })

  it('rejects when resources are short, without changing anything else', () => {
    const poor = withKanto(start(), { resources: { ...kanto(start()).resources, pokedollar: 0 } })
    const s = upgrade(poor, 'pokemon-center')
    expect(lastReason(s)).toMatch(/resources/)
    expect(kanto(s)).toEqual(kanto(poor))
  })

  it('rejects level 6', () => {
    let s = rich(start())
    for (let i = 0; i < 5; i++) s = upgrade(s, 'berry-farm')
    expect(kanto(s).buildings['berry-farm']).toBe(5)
    s = upgrade(s, 'berry-farm')
    expect(lastReason(s)).toMatch(/max level/)
    expect(kanto(s).buildings['berry-farm']).toBe(5)
  })

  it('rejects when the home node is not owned', () => {
    let s = rich(start())
    s = { ...s, nodes: s.nodes.map(n => (n.id === kanto(s).homeNodeId ? { ...n, owner: 'johto' } : n)) }
    expect(lastReason(upgrade(s, 'pokemon-center'))).toMatch(/home/)
  })

  it('rejects unknown buildings', () => {
    expect(lastReason(upgrade(start(), 'casino'))).toMatch(/unknown building/)
  })

  it('levels survive a save round trip', () => {
    let s = rich(start())
    s = upgrade(upgrade(s, 'berry-farm'), 'pokemon-center')
    expect(kanto(deserialize(serialize(s))).buildings).toEqual({ 'berry-farm': 1, 'pokemon-center': 1 })
  })

  it('effect values come from balance by level (0 when not built)', () => {
    const s = upgrade(upgrade(rich(start()), 'berry-farm'), 'berry-farm')
    expect(buildingEffect(kanto(s), 'berry-farm', pack)).toBe(B['berry-farm']!.effect[1])
    expect(buildingEffect(kanto(s), 'pokemon-center', pack)).toBe(0)
  })

  it('berry farm and friendly shop add monthly production', () => {
    let s = withKanto(rich(start()), { badges: 1 })
    s = upgrade(upgrade(s, 'berry-farm'), 'friendly-shop')
    expect(buildingYield(kanto(s), pack)).toEqual({ berries: B['berry-farm']!.effect[0], pokeballs: B['friendly-shop']!.effect[0] })
  })
})

describe('playtest-7 C3: research lab', async () => {
  const { readContentDir } = await import('../../scripts/lib/read-content.ts')
  const { parseContentPack } = await import('../../src/content/load.ts')
  const { nodeLevelCost, stoneAlternativePrice } = await import('../../src/systems/economy/buildings.ts')
  const { buildingEffectText } = await import('../../src/ui/panels/Buildings.tsx')
  const full = parseContentPack(readContentDir('content'))
  const fac = (id: string, lab: number) => ({ id, buildings: lab ? { 'research-lab': lab } : {} }) as unknown as import('../../src/core/types.ts').Faction

  it('the stone alternative drops 200 per level, 1500 → 500 at Lv5; Hoenn keeps 1500', () => {
    expect([0, 1, 2, 3, 4, 5].map(l => stoneAlternativePrice(fac('kanto', l), full))).toEqual([1500, 1300, 1100, 900, 700, 500])
    expect(stoneAlternativePrice(fac('hoenn', 5), full)).toBe(1500)
  })

  it('Hoenn: node upgrades −10% per level, −50% at Lv5 (400 → 200, 900 → 450); others unchanged', () => {
    expect(nodeLevelCost(fac('hoenn', 5), 1, full)).toEqual({ pokedollar: 200 })
    expect(nodeLevelCost(fac('hoenn', 5), 2, full)).toEqual({ pokedollar: 450 })
    expect(nodeLevelCost(fac('hoenn', 2), 1, full)).toEqual({ pokedollar: 320 })
    expect(nodeLevelCost(fac('kanto', 5), 1, full)).toEqual({ pokedollar: 400 })
    expect(nodeLevelCost(fac('hoenn', 5), full.balance.capture.nodeLevelCosts.length + 1, full)).toBeUndefined()
  })

  it('the building card text comes from balance', () => {
    expect(buildingEffectText('research-lab', 5, full, fac('kanto', 5))).toBe('연구 Lv5 · 돌 대신 500₽')
    expect(buildingEffectText('research-lab', 2, full, fac('hoenn', 2))).toBe('연구 Lv2 · 거점 레벨 올리기 비용 −20%')
  })
})
