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
