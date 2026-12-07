/** Node-only reader: loads a content directory into a RawContentPack (no validation). */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RawContentPack } from '../../src/content/load.ts'

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

function readDirJson(dir: string): unknown[] {
  return readdirSync(dir)
    .filter(f => f.endsWith('.json'))
    .sort()
    .map(f => readJson(join(dir, f)))
}

export function readContentDir(dir: string): RawContentPack {
  return {
    species: readJson(join(dir, 'generated/species.json')),
    ...(existsSync(join(dir, 'custom-species.json')) ? { customSpecies: readJson(join(dir, 'custom-species.json')) } : {}),
    ...(existsSync(join(dir, 'rebels.json')) ? { rebels: readJson(join(dir, 'rebels.json')) } : {}),
    ...(existsSync(join(dir, 'legends.json')) ? { legends: readJson(join(dir, 'legends.json')) } : {}),
    ...(existsSync(join(dir, 'special-bosses.json')) ? { bosses: readJson(join(dir, 'special-bosses.json')) } : {}),
    ...(existsSync(join(dir, 'quests.json')) ? { quests: readJson(join(dir, 'quests.json')) } : {}),
    ...(existsSync(join(dir, 'legend-moves.json')) ? { legendMoves: readJson(join(dir, 'legend-moves.json')) } : {}),
    ...(existsSync(join(dir, 'gift-encounters.json')) ? { gifts: readJson(join(dir, 'gift-encounters.json')) } : {}),
    ...(existsSync(join(dir, 'rewards.json')) ? { rewards: readJson(join(dir, 'rewards.json')) } : {}),
    moves: readJson(join(dir, 'generated/moves.json')),
    encounters: readJson(join(dir, 'generated/encounters.json')),
    movesByType: readJson(join(dir, 'moves-by-type.json')),
    moveOverrides: readJson(join(dir, 'move-overrides.json')),
    resources: readJson(join(dir, 'resources.json')),
    buildings: readJson(join(dir, 'buildings.json')),
    connections: readJson(join(dir, 'connections.json')),
    balance: readJson(join(dir, 'balance.json')),
    regions: readDirJson(join(dir, 'regions')),
    trainers: readDirJson(join(dir, 'trainers')),
    leagues: existsSync(join(dir, 'leagues')) ? readDirJson(join(dir, 'leagues')) : [],
  }
}
