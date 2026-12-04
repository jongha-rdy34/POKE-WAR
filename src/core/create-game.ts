import type { ContentPack } from '../content/load.ts'
import { createRng, pick, type RngState } from './rng.ts'
import type { Faction, GameLength, GameState, Gender, MapNode, RegionId, Resources, TrainerId, Difficulty } from './types.ts'

/** Bumped once per phase while in development (4 = phase 4: node levels, league, conquest). */
export const SCHEMA_VERSION = 15

export interface NewGameOptions {
  seed: number
  playerRegion: RegionId
  playerTrainer: TrainerId
  gender: Gender
  length: GameLength
  /** AI difficulty (D1); normal when omitted. */
  difficulty?: Difficulty
  /** Starter picked from the trainer's `starters.choice` (required when it is non-empty). Applied by systems/newGame. */
  starterChoice?: string
}

/** Thrown for invalid new-game options (UI input boundary). */
export class GameSetupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GameSetupError'
  }
}

const GENDERS: readonly Gender[] = ['male', 'female']

/** Fresh league / squad state. The default squad is formed at `startNode` once the starter joins (systems/index.ts newGame). */
function armyAt(_startNode: string): Pick<Faction, 'starterSpecies' | 'league' | 'squads' | 'nextSquadId' | 'wanted' | 'training' | 'trainingSince' | 'capitalLostTurn' | 'defeated' | 'dex' | 'quest'> {
  return {
    starterSpecies: null,
    league: { gymsBeaten: [], tries: {}, eliteFourBeaten: [], eliteFourCleared: false, champion: false },
    squads: [],
    nextSquadId: 1,
    wanted: {},
    training: [],
    trainingSince: {},
    capitalLostTurn: null,
    defeated: false,
    dex: [],
    quest: null,
  }
}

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
    const capital = content.capitals[region.id]!
    if (region.id === playerRegion.id) {
      factions.push({ id: region.id, trainerId: trainer.id, gender: opts.gender, controller: 'player', resources: startResources(content), homeNodeId: trainer.startNodeId ?? capital, pokemon: [], buildings: {}, badges: 0, ...armyAt(trainer.startNodeId ?? capital), stability: { [region.id]: content.balance.economy.stability.start } })
      continue
    }
    const candidates = content.trainers.filter(t => t.region === region.id)
    if (candidates.length === 0) throw new GameSetupError(`Region "${region.id}" has no trainer candidates`)
    const t = pick(rng, candidates)
    const g = pick(t.rng, GENDERS)
    rng = g.rng
    factions.push({ id: region.id, trainerId: t.value.id, gender: g.value, controller: 'ai', resources: startResources(content), homeNodeId: t.value.startNodeId ?? capital, pokemon: [], buildings: {}, badges: 0, ...armyAt(t.value.startNodeId ?? capital), stability: { [region.id]: content.balance.economy.stability.start } })
  }

  const nodes: MapNode[] = content.regions.flatMap(region =>
    region.nodes.map(n => ({ id: n.id, regionId: region.id, owner: region.id, level: 1 })),
  )

  return {
    schemaVersion: SCHEMA_VERSION,
    seed: opts.seed,
    rng,
    turn: 0,
    length: opts.length,
    difficulty: opts.difficulty ?? 'normal',
    status: 'playing',
    factions,
    nodes,
    nextPokemonId: 1,
    encounters: [],
    tension: { battles: 0, fainted: 0, value: 0 },
    result: null,
    rebellions: [],
    legends: {},
    log: [{ turn: 0, type: 'game-started', seed: opts.seed, playerFaction: playerRegion.id }],
  }
}
