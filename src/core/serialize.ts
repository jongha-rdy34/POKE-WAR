/**
 * Save format = the GameState as JSON. `schemaVersion` is checked first, then
 * the whole state is validated (saves are untrusted input: imports, old files).
 */
import { z } from 'zod'
import { SCHEMA_VERSION } from './create-game.ts'
import type { Command, GameEvent, GameState } from './types.ts'

export class SaveError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SaveError'
  }
}

const Uint32 = z.number().int().min(0).max(0xffffffff)
/**
 * Upper bound for counters and amounts in a save (resources, exp, ids…): far above anything a
 * game reaches, low enough to keep arithmetic exact (Codex/head review CX3: 1e308 was accepted).
 */
export const MAX_VALUE = 1e9
/** Turn numbers: unlimited games still stay far below this. */
const TurnNo = z.number().int().min(0).max(1e6)
const Id = z.string().min(1)
const Gender = z.enum(['male', 'female', 'genderless'])
const Tactic = z.enum(['aggressive', 'defensive', 'type-advantage', 'preserve'])
const Deploy = z.object({ pokemonId: z.string(), role: z.enum(['assault', 'hold', 'rear']), cell: z.object({ x: z.number().int(), y: z.number().int() }) })

const Cell = z.object({ x: z.number().int().min(0).max(100), y: z.number().int().min(0).max(100) })
const ReplaySide = z.object({
  faction: Id.nullable(),
  commander: Id.nullable(),
  tactic: Tactic,
  modifiers: z.object({ damageDealt: z.number().min(0).max(100), damageTaken: z.number().min(0).max(100), typePower: z.record(Id, z.number().min(-10).max(10)).optional() }),
  units: z.array(z.object({
    pokemonId: z.string(), species: Id, level: z.number().int().min(1).max(100), hp: z.number().int().min(0).max(MAX_VALUE),
    role: z.enum(['assault', 'hold', 'rear']), cell: Cell, shiny: z.boolean().optional(), champion: z.boolean().optional(),
  })).max(30),
})
/** playtest-7 C6: a decisive battle's setup and starting RNG, to fight it again on the story screen. */
const Replay = z.object({
  setup: z.object({ kind: z.enum(['war', 'league', 'mock']), attacker: ReplaySide, defender: ReplaySide }),
  rng: z.tuple([Uint32, Uint32, Uint32, Uint32]),
  result: z.object({ winner: z.enum(['attacker', 'defender']), ticks: z.number().int().min(0).max(100_000), hash: z.string().regex(/^[0-9a-f]{8}$/) }).optional(),
})

const CommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('pass'), faction: Id }),
  z.object({ type: z.literal('upgrade-building'), faction: Id, building: z.string() }),
  z.object({ type: z.literal('release-pokemon'), faction: Id, pokemonId: z.string() }),
  z.object({ type: z.literal('attempt-capture'), faction: Id, encounterId: z.string() }),
  z.object({ type: z.literal('skip-encounter'), faction: Id, encounterId: z.string() }),
  z.object({ type: z.literal('set-training'), faction: Id, pokemonIds: z.array(z.string()).max(100) }),
  z.object({ type: z.literal('set-wanted'), faction: Id, nodeId: Id, species: z.array(Id).max(10) }),
  z.object({ type: z.literal('evolve'), faction: Id, pokemonId: z.string(), into: z.string() }),
  z.object({ type: z.literal('upgrade-node'), faction: Id, nodeId: z.string() }),
  z.object({ type: z.literal('challenge-gym'), faction: Id, gymId: z.string(), squadId: z.string(), tactic: z.enum(['aggressive', 'defensive', 'type-advantage', 'preserve']), units: z.array(z.object({ pokemonId: z.string(), role: z.enum(['assault', 'hold', 'rear']), cell: z.object({ x: z.number().int(), y: z.number().int() }) })) }),
  z.object({ type: z.literal('challenge-league'), faction: Id, opponent: z.union([z.number().int().min(0).max(10), z.literal('champion')]), squadId: z.string(), tactic: z.enum(['aggressive', 'defensive', 'type-advantage', 'preserve']), units: z.array(z.object({ pokemonId: z.string(), role: z.enum(['assault', 'hold', 'rear']), cell: z.object({ x: z.number().int(), y: z.number().int() }) })) }),
  z.object({ type: z.literal('use-rare-candy'), faction: Id, pokemonId: z.string(), count: z.number().int().min(1).max(100).optional() }),
  z.object({ type: z.literal('choose-reward'), faction: Id, rewardId: Id, option: z.number().int().min(0).max(100) }),
  z.object({ type: z.literal('form-squad'), faction: Id, pokemonIds: z.array(z.string()) }),
  z.object({ type: z.literal('set-squad'), faction: Id, squadId: z.string(), pokemonIds: z.array(z.string()) }),
  z.object({ type: z.literal('disband-squad'), faction: Id, squadId: z.string() }),
  z.object({ type: z.literal('move-squad'), faction: Id, squadId: z.string(), to: z.string() }),
  z.object({ type: z.literal('invade'), faction: Id, squadId: z.string(), target: z.string(), tactic: Tactic, units: z.array(Deploy) }),
  z.object({ type: z.literal('challenge-boss'), faction: Id, bossId: z.string(), squadId: z.string(), tactic: Tactic, units: z.array(Deploy) }),
  z.object({
    type: z.literal('mock-battle'), faction: Id, tactic: z.enum(['aggressive', 'defensive', 'type-advantage', 'preserve']),
    units: z.array(z.object({ pokemonId: z.string(), role: z.enum(['assault', 'hold', 'rear']), cell: z.object({ x: z.number().int(), y: z.number().int() }) })),
    enemyLevel: z.number().int().min(1).max(100).optional(),
  }),
]) satisfies z.ZodType<Command>

const EventSchema = z.discriminatedUnion('type', [
  z.object({ turn: z.number().int(), type: z.literal('game-started'), seed: z.number(), playerFaction: Id }),
  z.object({ turn: z.number().int(), type: z.literal('command-accepted'), command: CommandSchema }),
  z.object({ turn: z.number().int(), type: z.literal('command-rejected'), command: CommandSchema, reason: z.string() }),
  z.object({ turn: z.number().int(), type: z.literal('turn-ended'), top6: z.record(Id, z.number().min(0).max(100)).optional() }),
  z.object({ turn: z.number().int(), type: z.literal('income'), faction: Id, gained: z.record(z.string(), z.number()) }),
  z.object({ turn: z.number().int(), type: z.literal('berry-shortage'), faction: Id, missing: z.number().min(0) }),
  z.object({ turn: z.number().int(), type: z.literal('building-upgraded'), faction: Id, building: z.string(), level: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('node-upgraded'), faction: Id, nodeId: Id, level: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('army-moved'), faction: Id, from: Id, to: Id }),
  z.object({ turn: z.number().int(), type: z.literal('gym-cleared'), faction: Id, gymId: Id, leader: z.string(), badges: z.number().int(), auto: z.boolean() }),
  z.object({ turn: z.number().int(), type: z.literal('league-challenge-failed'), faction: Id, stage: z.string(), penalty: z.number() }),
  z.object({ turn: z.number().int(), type: z.literal('elite-four-member-defeated'), faction: Id, index: z.number().int(), name: z.string() }),
  z.object({ turn: z.number().int(), type: z.literal('elite-four-cleared'), faction: Id }),
  z.object({ turn: z.number().int(), type: z.literal('became-champion'), faction: Id, defeated: z.string() }),
  z.object({ turn: z.number().int(), type: z.literal('pokemon-added'), faction: Id, pokemonId: Id, species: Id, level: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('roster-full'), faction: Id, species: Id }),
  z.object({ turn: z.number().int(), type: z.literal('pokemon-released'), faction: Id, pokemonId: Id }),
  z.object({ turn: z.number().int(), type: z.literal('capture-succeeded'), faction: Id, species: Id, level: z.number().int(), pokemonId: Id }),
  z.object({ turn: z.number().int(), type: z.literal('capture-failed'), faction: Id, species: Id, level: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('encounters-expired'), faction: Id, count: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('level-up'), faction: Id, pokemonId: Id, level: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('evolved'), faction: Id, pokemonId: Id, from: Id, to: Id }),
  z.object({
    turn: z.number().int(), type: z.literal('battle-resolved'), kind: z.enum(['war', 'league', 'mock']),
    attacker: Id.nullable(), defender: Id.nullable(), winner: z.enum(['attacker', 'defender']), reason: z.enum(['wipeout', 'time-limit']),
  }),
  z.object({ turn: z.number().int(), type: z.literal('squad-formed'), faction: Id, squadId: Id, nodeId: Id }),
  z.object({ turn: z.number().int(), type: z.literal('squad-disbanded'), faction: Id, squadId: Id, defeated: z.boolean() }),
  z.object({ turn: z.number().int(), type: z.literal('squad-moved'), faction: Id, squadId: Id, from: Id, to: Id }),
  z.object({ turn: z.number().int(), type: z.literal('squad-sailed'), faction: Id, squadId: Id, from: Id, to: Id, arriveTurn: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('invasion'), faction: Id, defender: Id.nullable(), nodeId: Id, won: z.boolean(), champion: z.boolean(), garrison: z.boolean(), replay: Replay.optional() }),
  z.object({ turn: z.number().int(), type: z.literal('node-captured'), faction: Id, nodeId: Id, from: Id.nullable() }),
  z.object({ turn: z.number().int(), type: z.literal('capital-lost'), faction: Id, nodeId: Id, deadline: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('capital-recovered'), faction: Id, nodeId: Id }),
  z.object({ turn: z.number().int(), type: z.literal('faction-defeated'), faction: Id }),
  z.object({ turn: z.number().int(), type: z.literal('region-absorbed'), faction: Id, from: Id, nodes: z.array(Id) }),
  z.object({ turn: z.number().int(), type: z.literal('stability-changed'), faction: Id, region: Id, from: z.number(), to: z.number() }),
  z.object({ turn: z.number().int(), type: z.literal('rebellion-started'), faction: Id, region: Id, nodeId: Id, group: Id, defected: z.boolean() }),
  z.object({ turn: z.number().int(), type: z.literal('rebellion-suppressed'), faction: Id, nodeId: Id, group: Id, against: Id.nullable() }),
  z.object({ turn: z.number().int(), type: z.literal('uprising-started'), kind: z.enum(['minor', 'great']), nodes: z.array(Id), legend: Id.nullable(), tension: z.number() }),
  z.object({ turn: z.number().int(), type: z.literal('uprising-ended'), faction: Id, tension: z.number() }),
  z.object({ turn: z.number().int(), type: z.literal('legend-claimed'), faction: Id, species: Id, via: z.string() }),
  z.object({ turn: z.number().int(), type: z.literal('hideouts-appeared'), faction: Id, group: Id, nodes: z.array(Id) }),
  z.object({ turn: z.number().int(), type: z.literal('boss-appeared'), faction: Id, boss: Id, nodeId: Id }),
  z.object({ turn: z.number().int(), type: z.literal('boss-defeated'), faction: Id, boss: Id, item: Id.nullable() }),
  z.object({ turn: z.number().int(), type: z.literal('quest-step'), faction: Id, quest: Id, step: z.number().int() }),
  z.object({ turn: z.number().int(), type: z.literal('quest-completed'), faction: Id, quest: Id, reward: z.string(), substitute: z.boolean() }),
  z.object({ turn: z.number().int(), type: z.literal('reward-offered'), faction: Id, rewardId: Id, title: z.string() }),
  z.object({ turn: z.number().int(), type: z.literal('reward-granted'), faction: Id, title: z.string(), species: z.array(Id).max(10), pokedollar: z.number().int().min(0).max(MAX_VALUE) }),
  z.object({ turn: z.number().int(), type: z.literal('game-ended'), reason: z.enum(['length-reached', 'conquest', 'defeat']), winner: Id.nullable().optional() }),
]) satisfies z.ZodType<GameEvent>

export const GameStateSchema = z.object({
  schemaVersion: z.number().int(),
  seed: Uint32,
  rng: z.tuple([Uint32, Uint32, Uint32, Uint32]),
  turn: TurnNo,
  length: z.union([z.literal(24), z.literal(36), z.literal('unlimited')]),
  difficulty: z.enum(['easy', 'normal', 'hard']),
  status: z.enum(['playing', 'ended']),
  factions: z.array(z.object({
    id: Id,
    trainerId: Id,
    gender: z.enum(['male', 'female']),
    controller: z.enum(['player', 'ai']),
    resources: z.record(z.string(), z.number().min(0).max(MAX_VALUE)),
    homeNodeId: Id,
    pokemon: z.array(z.object({
      id: Id,
      species: Id,
      level: z.number().int().min(1).max(100),
      exp: z.number().int().min(0).max(MAX_VALUE),
      hp: z.number().int().min(0).max(MAX_VALUE),
      faintedTurn: TurnNo.nullable(),
      acquiredTurn: TurnNo,
      lastBattleTurn: TurnNo.nullable(),
      variant: z.number().min(0).lt(1),
      gender: Gender,
    })),
    buildings: z.record(z.string(), z.number().int().min(1).max(100)),
    badges: z.number().int().min(0).max(100),
    starterSpecies: Id.nullable(),
    league: z.object({
      gymsBeaten: z.array(Id),
      tries: z.record(z.string().max(80), TurnNo),
      eliteFourBeaten: z.array(z.number().int().min(0).max(10)).max(10),
      eliteFourCleared: z.boolean(),
      champion: z.boolean(),
    }),
    squads: z.array(z.object({
      id: Id,
      nodeId: Id,
      pokemonIds: z.array(Id).max(10),
      movedTurn: TurnNo.nullable(),
      challengedTurn: TurnNo.nullable(),
      voyage: z.object({ to: Id, arriveTurn: TurnNo, tactic: Tactic, units: z.array(Deploy) }).nullable(),
    })),
    nextSquadId: z.number().int().positive().max(MAX_VALUE),
    wanted: z.record(Id, z.array(Id).max(10)),
    training: z.array(z.string()).max(100),
    trainingSince: z.record(z.string(), TurnNo),
    capitalLostTurn: TurnNo.nullable(),
    defeated: z.boolean(),
    dex: z.array(Id).max(10_000),
    stability: z.record(Id, z.number().min(0).max(100)),
    quest: z.object({
      id: Id, step: z.number().int().min(0).max(100), done: z.boolean(), items: z.array(Id).max(100),
      bossesDefeated: z.array(Id).max(100),
      hideouts: z.array(z.object({ target: Id, node: Id.nullable(), state: z.enum(['pending', 'active', 'cleared']) })).max(20),
      rewardLevel: z.number().int().min(1).max(100).optional(),
    }).nullable(),
    pendingRewards: z.array(z.object({
      id: Id, title: z.string().max(100),
      options: z.array(z.object({ species: z.array(z.object({ id: Id, level: z.number().int().min(1).max(100) })).max(6), pokedollar: z.number().int().min(0).max(MAX_VALUE) })).min(1).max(30),
    })).max(10).optional(),
    milestones: z.array(z.number().int().min(1).max(100)).max(10).optional(),
  })),
  nodes: z.array(z.object({ id: Id, regionId: Id, owner: Id.nullable(), level: z.number().int().min(1).max(100) })),
  nextPokemonId: z.number().int().positive().max(MAX_VALUE),
  tension: z.object({ battles: z.number().int().min(0).max(MAX_VALUE), fainted: z.number().int().min(0).max(MAX_VALUE), value: z.number().min(0).max(100) }),
  result: z.object({
    reason: z.enum(['conquest', 'score', 'defeat']),
    winner: Id.nullable(),
    scores: z.record(z.string(), z.number().min(-MAX_VALUE).max(MAX_VALUE)),
  }).nullable(),
  rebellions: z.array(z.object({
    id: Id,
    kind: z.enum(['rebels', 'uprising', 'great-uprising', 'hideout']),
    group: Id,
    nodeId: Id,
    against: Id.nullable(),
    units: z.array(z.object({ species: Id, level: z.number().int().min(1).max(100) })).max(20),
    legend: Id.nullable(),
    since: TurnNo,
  })).max(1000),
  legends: z.record(Id, Id),
  encounters: z.array(z.object({
    id: Id, faction: Id, nodeId: Id, species: Id, level: z.number().int().min(1).max(100), guaranteed: z.boolean(), gender: Gender,
  })),
  log: z.array(EventSchema),
}) satisfies z.ZodType<GameState>

export function serialize(state: GameState): string {
  return JSON.stringify(state)
}

export function deserialize(json: string): GameState {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new SaveError('Save file is not valid JSON')
  }
  const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion
  if (version !== SCHEMA_VERSION) {
    throw new SaveError(`Unsupported save schema version ${String(version)} (expected ${SCHEMA_VERSION})`)
  }
  const r = GameStateSchema.safeParse(raw)
  if (!r.success) throw new SaveError(`Corrupted save:\n${z.prettifyError(r.error)}`)
  return r.data
}
