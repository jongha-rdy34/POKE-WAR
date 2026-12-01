/** league: NPC teams — gym tiers by badge count, elite four / champion entries (SPEC-start-and-league §3–4). */
import type { Balance, FormationRow, Gym, TeamEntry } from '../../content/schema.ts'
import { pick, type RngState } from '../../core/rng.ts'

type Tier = Balance['league']['tiers'][number]
type TierId = Tier['id']

export function tierFor(badges: number, balance: Balance): Tier {
  return balance.league.tiers.find(t => badges <= t.maxBadges) ?? balance.league.tiers.at(-1)!
}

/** n levels evenly spaced in [lo, hi]; the last member is the strongest. */
export function spreadLevels([lo, hi]: readonly [number, number], n: number): number[] {
  if (n <= 1) return [hi]
  return Array.from({ length: n }, (_, i) => Math.round(lo + ((hi - lo) * i) / (n - 1)))
}

export interface NpcMember {
  species: string
  level: number
}

export interface GymTeam {
  leader: string
  type: Gym['type']
  tier: TierId
  members: NpcMember[]
}

const ORDER: TierId[] = ['early', 'mid', 'late']

export function gymTeam(gym: Gym, badges: number, playerTrainer: string, balance: Balance): GymTeam {
  const who = gym.leaderByTrainer?.[playerTrainer] ?? gym
  const tier = tierFor(badges, balance)
  // Missing tier → nearest available, later tiers first (Viridian is late-only).
  const i = ORDER.indexOf(tier.id)
  const candidates = [i, i + 1, i - 1, i + 2, i - 2].filter(k => k >= 0 && k < ORDER.length).map(k => ORDER[k]!)
  const used = candidates.find(id => who.tiers[id]) ?? 'late'
  const species = who.tiers[used]!
  const range = balance.league.tiers.find(t => t.id === used)!.levels
  const levels = spreadLevels(range, species.length)
  return { leader: who.leader, type: who.type, tier: used, members: species.map((s, k) => ({ species: s, level: levels[k]! })) }
}

/** Resolves elite four / champion entries. `playerStarter` answers counterStarter (dropped if unknown). */
export interface ResolvedMember { species: string; shiny: boolean; row?: FormationRow; y?: number }

export function resolveTeam(entries: readonly TeamEntry[], rng: RngState, playerStarter: string | null): { species: string[]; shiny: boolean[]; members: ResolvedMember[]; rng: RngState } {
  let r = rng
  const species: string[] = []
  const shiny: boolean[] = []
  const members: ResolvedMember[] = []
  for (const e of entries) {
    const before = species.length
    shiny[species.length] = false
    if (typeof e === 'string') species.push(e)
    else if ('species' in e) {
      shiny[species.length] = e.shiny === true
      species.push(e.species)
    } else if ('oneOf' in e) {
      const p = pick(r, e.oneOf)
      r = p.rng
      species.push(p.value)
    } else if (playerStarter && e.counterStarter[playerStarter]) species.push(e.counterStarter[playerStarter])
    if (species.length > before) {
      const m: ResolvedMember = { species: species[before]!, shiny: shiny[before] ?? false }
      if (typeof e !== 'string' && e.row) m.row = e.row
      if (typeof e !== 'string' && e.y !== undefined) m.y = e.y
      members.push(m)
    }
  }
  return { species, shiny: species.map((_, i) => shiny[i] ?? false), members, rng: r }
}
