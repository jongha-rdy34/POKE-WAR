import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

function sim(...args: string[]): { stdout: string; json: SimSummary } {
  const stdout = execFileSync(process.execPath, ['scripts/sim.ts', ...args, '--json'], { encoding: 'utf8' })
  return { stdout, json: JSON.parse(stdout) as SimSummary }
}

interface SimSummary {
  seed: number
  turns: number
  status: string
  factions: { id: string; trainer: string; nodes: number }[]
  stateHash: string
  ms: { total: number; perTurnMax: number }
  deterministic: boolean | null
  invariantViolations: number
  rebellions: number
  unownedNodes: number
  levels?: { top6Avg: Record<string, number[]> }
}

describe('npm run sim (headless, Node only)', () => {
  it('runs 36 turns, ends the game and reports nodes per faction', () => {
    const { json } = sim('--seed', '1', '--turns', '36')
    // A conquest may end the game before month 36.
    expect(json).toMatchObject({ seed: 1, status: 'ended' })
    expect(json.turns).toBeLessThanOrEqual(36)
    expect(json.factions.map(f => f.id).sort()).toEqual(['hoenn', 'johto', 'kanto', 'sinnoh'])
    // Every node is held by a faction or has no owner (rebels, uprisings).
    expect(json.factions.reduce((s, f) => s + f.nodes, 0) + json.unownedNodes).toBe(40)
  })

  it('reports levels and holds the invariants (resources >= 0, roster <= cap)', () => {
    const { json } = sim('--seed', '3', '--turns', '36', '--report', 'levels', '--badges', '2')
    expect(json.invariantViolations).toBe(0)
    // One entry per month played (a conquest victory may end the game before month 36).
    const months = json.levels!.top6Avg.kanto!.length
    expect(months).toBeGreaterThanOrEqual(24)
    for (const series of Object.values(json.levels!.top6Avg)) expect(series).toHaveLength(months)
  })

  it('determinism check: same seed → same final state hash', () => {
    const a = sim('--seed', '42', '--turns', '36', '--check-determinism').json
    expect(a.deterministic).toBe(true)
    expect(sim('--seed', '42', '--turns', '36').json.stateHash).toBe(a.stateHash)
  }, 30_000) // three 36-month games with the phase 6 AI planning every month
})

describe('sim mock battles (level pacing stand-in)', () => {
  it('runs with --mock-battles and keeps the invariants and determinism', () => {
    const { json } = sim('--seed', '2', '--turns', '12', '--report', 'levels', '--mock-battles', '1', '--mock-enemy', 'ahead:3', '--check-determinism')
    expect(json.invariantViolations).toBe(0)
    expect(json.deterministic).toBe(true)
  })
})
