/**
 * Browser content loader: bundles the content/ JSON with Vite and validates it once.
 * File order is sorted by path to match scripts/lib/read-content.ts (same faction order → same RNG draws).
 * Vite glob import: https://vite.dev/guide/features#glob-import
 */
import { parseContentPack, type ContentPack, type RawContentPack } from '../content/load.ts'

// Glob options must be inline literals: Vite analyzes them statically.
const generated = import.meta.glob<unknown>('../../content/generated/*.json', { eager: true, import: 'default' })
const root = import.meta.glob<unknown>('../../content/*.json', { eager: true, import: 'default' })
const regions = import.meta.glob<unknown>('../../content/regions/*.json', { eager: true, import: 'default' })
const trainers = import.meta.glob<unknown>('../../content/trainers/*.json', { eager: true, import: 'default' })
const leagues = import.meta.glob<unknown>('../../content/leagues/*.json', { eager: true, import: 'default' })

function file(map: Record<string, unknown>, name: string): unknown {
  const key = Object.keys(map).find(k => k.endsWith(`/${name}`))
  if (!key) throw new Error(`content file missing: ${name}`)
  return map[key]
}

const sortedValues = (map: Record<string, unknown>): unknown[] =>
  Object.keys(map).sort().map(k => map[k])

export function loadBundledContent(): ContentPack {
  const raw: RawContentPack = {
    species: file(generated, 'species.json'),
    customSpecies: file(root, 'custom-species.json'),
    rebels: file(root, 'rebels.json'),
    legends: file(root, 'legends.json'),
    bosses: file(root, 'special-bosses.json'),
    quests: file(root, 'quests.json'),
    legendMoves: file(root, 'legend-moves.json'),
    gifts: file(root, 'gift-encounters.json'),
    rewards: file(root, 'rewards.json'),
    moves: file(generated, 'moves.json'),
    encounters: file(generated, 'encounters.json'),
    movesByType: file(root, 'moves-by-type.json'),
    moveOverrides: file(root, 'move-overrides.json'),
    resources: file(root, 'resources.json'),
    buildings: file(root, 'buildings.json'),
    connections: file(root, 'connections.json'),
    balance: file(root, 'balance.json'),
    regions: sortedValues(regions),
    trainers: sortedValues(trainers),
    leagues: sortedValues(leagues),
  }
  return parseContentPack(raw)
}
