import type { ContentPack } from '../content/load.ts'
import { createRng, pick, type RngState } from './rng.ts'
import type { Faction, GameLength, GameState, Gender, MapNode, RegionId, Resources, TrainerId } from './types.ts'

export const SCHEMA_VERSION = 1

export interface NewGameOptions {
  seed: number
  playerRegion: RegionId
  playerTrainer: TrainerId
  gender: Gender
  length: GameLength
}

/** Thrown for invalid new-game options (UI input boundary). */
export class GameSetupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GameSetupError'
  }
}

const GENDERS: readonly Gender[] = ['male', 'female']

function startResources(content: ContentPack): Resources {
  const res: Resources = Object.fromEntries(content.resources.map(r => [r.id, 0]))
  return { ...res, ...content.balance.start.resources }
}

export function createGame(opts: NewGameOptions, content: ContentPack): GameState {
  const playerRegion = content.regions.find(r => r.id === opts.playerRegion)
  if (!playerRegion) throw new GameSetupError(`Unknown region "${opts.playerRegion}"`)
  const trainer = content.trainers.find(t => t.id === opts.playerTrainer)
  if (!trainer || trainer.region !== playerRegion.id) {
    throw new GameSetupError(`Trainer "${opts.playerTrainer}" is not a candidate of region "${playerRegion.id}"`)
  }

  let rng: RngState = createRng(opts.seed)
  const factions: Faction[] = []
  for (const region of content.regions) {
    const capitalNodeId = content.capitals[region.id]!
    if (region.id === playerRegion.id) {
      factions.push({ id: region.id, trainerId: trainer.id, gender: opts.gender, controller: 'player', resources: startResources(content), capitalNodeId })
      continue
    }
    const candidates = content.trainers.filter(t => t.region === region.id)
    if (candidates.length === 0) throw new GameSetupError(`Region "${region.id}" has no trainer candidates`)
    const t = pick(rng, candidates)
    const g = pick(t.rng, GENDERS)
    rng = g.rng
    factions.push({ id: region.id, trainerId: t.value.id, gender: g.value, controller: 'ai', resources: startResources(content), capitalNodeId })
  }

  const nodes: MapNode[] = content.regions.flatMap(region =>
    region.nodes.map(n => ({ id: n.id, regionId: region.id, owner: region.id })),
  )

  return {
    schemaVersion: SCHEMA_VERSION,
    seed: opts.seed,
    rng,
    turn: 0,
    length: opts.length,
    status: 'playing',
    factions,
    nodes,
    log: [{ turn: 0, type: 'game-started', seed: opts.seed, playerFaction: playerRegion.id }],
  }
}
