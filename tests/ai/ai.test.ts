import { describe, expect, it } from 'vitest'
import { playAiTurn } from '../../src/ai/index.ts'
import { moneyShares, planMonth, trainerWeights, type Candidate, type Domain, type Generator, type TraceEntry } from '../../src/ai/plan.ts'
import { newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const start = () => newGame({ seed: 4, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)

describe('AI basics (mini pack)', () => {
  it('tries AI encounters (unwanted ones expire without a command) and leaves the player alone', () => {
    const before = start()
    const s = playAiTurn(before, pack)
    expect(s.log.some(e => (e.type === 'capture-succeeded' || e.type === 'capture-failed') && e.faction === 'johto')).toBe(true)
    expect(s.log.some(e => e.type === 'command-accepted' && e.command.type === 'skip-encounter')).toBe(false)
    expect(s.encounters.filter(e => e.faction === 'kanto')).toEqual(before.encounters.filter(e => e.faction === 'kanto'))
  })

  it('economy spends at most its money share and takes at most maxDomainShare of the slots', () => {
    let s = start()
    const money = 100000
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, badges: 2, resources: { ...f.resources, pokedollar: money } } : f)) }
    const trace: TraceEntry[] = []
    s = playAiTurn(s, pack, { trace })
    const A = pack.balance.ai
    const economy = trace.filter(t => t.faction === 'johto' && t.domain === 'economy')
    expect(economy.length).toBeGreaterThan(0)
    expect(economy.length).toBeLessThanOrEqual(Math.floor(A.maxDomainShare * A.actionsPerMonth))
    const share = moneyShares(trainerWeights(s, 'johto', pack), A.domainFloor).economy
    expect(money - s.factions.find(f => f.id === 'johto')!.resources.pokedollar!).toBeLessThanOrEqual(money * share)
  })

  it('league domain moves the army toward an open gym or challenges one', () => {
    const s = playAiTurn(start(), pack)
    expect(s.log.some(e => (e.type === 'army-moved' || e.type === 'gym-cleared' || e.type === 'league-challenge-failed') && e.faction === 'johto')).toBe(pack.leagues.johto !== undefined)
  })

  it('never spends below zero pokeballs', () => {
    let s = start()
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, resources: { ...f.resources, pokeballs: 1 } } : f)) }
    s = playAiTurn(s, pack)
    expect(s.factions.find(f => f.id === 'johto')!.resources.pokeballs).toBe(0)
  })
})

describe('AI-1 planner (A1, A7a)', () => {
  const stub = (domain: Domain, n: number, utility: number): Candidate[] =>
    Array.from({ length: n }, (_, i) => ({ domain, key: `${domain}:${i}`, utility: utility - i * 0.01, run: (st) => ({ ...st, turn: st.turn }) }))
  const gens = (u: Partial<Record<Domain, number>>): Record<Domain, Generator> => Object.fromEntries((['economy', 'power', 'league', 'military', 'quest'] as const).map(d => [d, () => (u[d] ? stub(d, 10, u[d]) : [])])) as unknown as Record<Domain, Generator>

  it('floor: every domain with a candidate acts first, even against a heavy leaning; cap holds', () => {
    const s = start()
    const plan = planMonth(s, { content: pack, faction: 'johto', budget: { left: 0 } }, gens({ economy: 0.9, power: 0.9, league: 0.9, military: 0.9, quest: 0.1 }))
    const A = pack.balance.ai
    expect(plan.trace.filter(t => t.phase === 'floor').map(t => t.domain).sort()).toEqual(['economy', 'league', 'military', 'power', 'quest'])
    expect(plan.trace).toHaveLength(A.actionsPerMonth)
    for (const d of ['economy', 'power', 'league', 'military'] as const) expect(plan.trace.filter(t => t.domain === d).length).toBeLessThanOrEqual(Math.floor(A.maxDomainShare * A.actionsPerMonth))
  })

  it('deterministic: same state, same plan; failed candidates do not consume slots', () => {
    const s = start()
    const g = gens({ economy: 0.5, power: 0.7 })
    const a = planMonth(s, { content: pack, faction: 'johto', budget: { left: 0 } }, g)
    expect(planMonth(s, { content: pack, faction: 'johto', budget: { left: 0 } }, g).trace).toEqual(a.trace)
    const failing = { ...g, league: () => [{ domain: 'league' as const, key: 'nope', utility: 1, run: () => null }] }
    expect(planMonth(s, { content: pack, faction: 'johto', budget: { left: 0 } }, failing).trace.some(t => t.domain === 'league')).toBe(false)
  })
})
