/**
 * Core game-state contract (sim-core). Plain JSON-serializable data only:
 * no classes, functions, Maps or Dates, so serialize() is a JSON round trip.
 *
 * Static data (node names, edges, species…) lives in the content pack;
 * the state only holds what changes during a game and refers to content by id.
 */
import type { BattleSetup } from '../systems/battle/types.ts'
import type { RngState } from './rng.ts'

/** Content ids are PokeAPI-style slugs (`kanto`, `pallet-town`, `nidoran-m`). */
export type RegionId = string
export type NodeId = string
export type TrainerId = string
/** A faction is identified by its home region id. */
export type FactionId = RegionId
/** Resource ids come from balance.json (`pokedollar`, `berries`, `pokeballs`, specialties). */
export type ResourceId = string
export type Resources = Record<ResourceId, number>

export type Gender = 'male' | 'female'
export type GameLength = 24 | 36 | 'unlimited'
/** AI difficulty (SPEC-delta-playtest3 D1): scales the exp AI pokemon gain. */
export type Difficulty = 'easy' | 'normal' | 'hard'
export type Controller = 'player' | 'ai'

export interface Faction {
  id: FactionId
  trainerId: TrainerId
  gender: Gender
  controller: Controller
  resources: Resources
  /** Base node ("본거지"): where buildings stand. Defaults to the region capital, or the trainer's startNodeId. */
  homeNodeId: NodeId
  pokemon: PokemonInstance[]
  /** building id → level (absent = not built). Buildings stand at homeNodeId. */
  buildings: Record<string, number>
  /** League badges (0–8). Set by the league module (phase 4). */
  badges: number
  /** Starter species the trainer picked (champion counter-picks it), or null. */
  starterSpecies: string | null
  league: LeagueProgress
  /** War squads (부대, phase 4C). Cap: base 2, elite four 3, champion 4. */
  squads: Squad[]
  /** Counter for squad ids (`sq-<faction>-<n>`). */
  nextSquadId: number
  /** Pokemon in training slots (SPEC-delta-playtest2 T): grow every month, never in a squad, cannot battle. */
  training: string[]
  /** Turn each pokemon in `training` was assigned (catch-up pace, SPEC-delta-playtest3 D3). Same keys as `training`. */
  trainingSince: Record<string, number>
  /** Wanted species per node (up to balance.capture.wantedMax, from that node's table): drawn ×wantedWeight (SPEC-delta-playtest2 W). */
  wanted: Record<NodeId, string[]>
  /** Turn the capital was lost, or null; not regained within the limit → defeat (SPEC 승리). */
  capitalLostTurn: number | null
  /** Out of the game: issues no commands. */
  defeated: boolean
  /** The trainer's quest progress (phase 5C), or null when the trainer has none. */
  quest: QuestProgress | null
  /** Phase 15 T1: rewards waiting for the player's pick. */
  pendingRewards?: PendingReward[]
  /** Phase 15 T1: Chosen One stages already received (top-6 average thresholds). */
  milestones?: number[]
  /**
   * 도감: every species this faction has ever owned (caught, given, evolved into), sorted.
   * Kept after release; counts toward the final score (CX5).
   */
  dex: string[]
  /** Stability 0–100 per region this faction holds (home region always; occupied regions from their first capture). */
  stability: Record<RegionId, number>
}

export interface QuestProgress {
  id: string
  /** Index of the current step (= steps.length when done). */
  step: number
  done: boolean
  /** Quest items held (e.g. the red orb from Archie). */
  items: string[]
  bossesDefeated: string[]
  /**
   * Forced hideout event (T3), one record per target node: pending (not placed yet; retried
   * every month, on a substitute node if the target is not ours), active (a force holds `node`),
   * cleared (the faction stormed it). Codex I2.
   */
  hideouts: HideoutRecord[]
  /** Phase 15 T2: the level of the legend beaten in the quest battle (its reward joins at that level). */
  rewardLevel?: number
}

/** Phase 15: one option of a reward — pokemon at their levels and/or pokedollars. */
export interface RewardBundle { species: { id: string; level: number }[]; pokedollar: number }
/** Phase 15: a reward the player picks (Chosen One stages, Creator's Trial); the AI picks at once. */
export interface PendingReward { id: string; title: string; options: RewardBundle[] }

export interface HideoutRecord {
  target: NodeId
  node: NodeId | null
  state: 'pending' | 'active' | 'cleared'
}

/**
 * Hostile neutral force holding a node (phase 5): rebels (stability < 30), defections (< 10),
 * uprisings of wild pokemon (5B). The node has no owner while it stands.
 */
export interface Rebellion {
  id: string
  /** hideout = forced quest event (T3): the node keeps its owner but is occupied (no production). */
  kind: 'rebels' | 'uprising' | 'great-uprising' | 'hideout'
  /** Rebel group id (content/rebels.json) or 'wild' for uprisings. */
  group: string
  nodeId: NodeId
  /** Faction it rose against (the node's owner when it appeared), or null. */
  against: FactionId | null
  units: { species: string; level: number }[]
  /** Great uprising: the ownerless legendary leading it. */
  legend: string | null
  /** Turn it appeared (uprising truce length, SPEC-delta-playtest2 U). */
  since: number
}

/** A war squad: the trainer commands up to 10 pokemon (SPEC 부대). */
export interface Squad {
  id: string
  /** Node it stands at (while at sea: the port it left). */
  nodeId: NodeId
  pokemonIds: string[]
  /** Turn it last moved or fought (once a month), or null. */
  movedTurn: number | null
  /** Turn it last challenged a gym or special boss (once a month, SPEC-delta-playtest1 R4), or null. */
  challengedTurn: number | null
  /** At sea between regions: lands at `to` on `arriveTurn`; invades with these orders if `to` is not ours. */
  voyage: Voyage | null
}

export interface Voyage {
  to: NodeId
  arriveTurn: number
  tactic: BattleTactic
  units: DeployOrder[]
}

/** How the game ended (null while playing). */
export interface GameResult {
  reason: 'conquest' | 'score' | 'defeat'
  /** Winning faction; null when the player lost. */
  winner: FactionId | null
  /** Score per faction at the end (SPEC: 영토×10 + 도감 + 배지×5 + 평균 안정도). */
  scores: Record<FactionId, number>
}

/** An elite four member by index (0–3) or the champion. */
export type LeagueOpponent = number | 'champion'

export interface LeagueProgress {
  gymsBeaten: string[]
  /**
   * Last turn each gym ("gym:<id>"), special boss ("boss:<id>"), elite four member ("e4:<index>") or
   * the champion ("champion") was challenged (once per faction a month, R4 / playtest-2 L).
   */
  tries: Record<string, number>
  /** Elite four members beaten (indexes into the league's eliteFour, sorted); they stay beaten (playtest-2 L). */
  eliteFourBeaten: number[]
  /** All four beaten: may invade other regions and challenge the champion. */
  eliteFourCleared: boolean
  champion: boolean
}

/** One owned pokemon. Moves and stats are derived from species + level (content + balance). */
export interface PokemonInstance {
  id: string
  species: string
  level: number
  /** Total experience points (original growth-rate curves). */
  exp: number
  /** Current HP; persists between months. */
  hp: number
  /** Turn on which it fainted (cannot fight the following month), or null. */
  faintedTurn: number | null
  /** Turn it joined the faction (friendship evolutions count months held). */
  acquiredTurn: number
  /** Last turn it fought (no idle training that month), or null. */
  lastBattleTurn: number | null
  /**
   * Hidden per-pokemon value in [0, 1), fixed from the game seed when it joins. Picks
   * non-gender branch evolutions (Wurmple, Tyrogue; SPEC-delta-exp-gender §2).
   */
  variant: number
  /** From the original gender ratio, fixed from the seed when it joins (SPEC-delta-exp-gender §2). */
  gender: PokemonGender
}

export type PokemonGender = 'male' | 'female' | 'genderless'

/** Battle vocabulary shared by commands and the battle module (spec/SPEC-battle.md). */
export type BattleRole = 'assault' | 'hold' | 'rear'
export type BattleTactic = 'aggressive' | 'defensive' | 'type-advantage' | 'preserve'
export type BattleKind = 'war' | 'league' | 'mock'
export type BattleSideId = 'attacker' | 'defender'
export interface GridCell {
  x: number
  y: number
}
export interface DeployOrder {
  pokemonId: string
  role: BattleRole
  cell: GridCell
}

export interface MapNode {
  id: NodeId
  regionId: RegionId
  owner: FactionId | null
  /** Node level 1..N: monthly encounters at this node (SPEC-delta-balance-capture §5). */
  level: number
}

export interface Encounter {
  id: string
  faction: FactionId
  nodeId: NodeId
  species: string
  level: number
  /** Guaranteed-capture event (SPEC 확정 포획 이벤트). */
  guaranteed: boolean
  /** Shown before capture; the captured pokemon keeps it. */
  gender: PokemonGender
}

export type GameStatus = 'playing' | 'ended'

export interface GameState {
  schemaVersion: number
  seed: number
  rng: RngState
  /** Months elapsed since the start (0 = first month, before any advanceTurn). */
  turn: number
  length: GameLength
  difficulty: Difficulty
  status: GameStatus
  factions: Faction[]
  nodes: MapNode[]
  /** Counter for PokemonInstance ids (`pk-<n>`). */
  nextPokemonId: number
  /** Wild encounters open this month; unresolved ones expire at month end. */
  encounters: Encounter[]
  /** World tension (SPEC 세계 긴장도): `value` 0–100 drives uprisings; battles/fainted are running counts. */
  tension: { battles: number; fainted: number; value: number }
  result: GameResult | null
  /** Rebels and uprisings holding nodes. */
  rebellions: Rebellion[]
  /** World legend registry (T6): legendary species → faction that claimed it. One of each in the world. */
  legends: Record<string, FactionId>
  log: GameEvent[]
}

/**
 * Commands are the only way the UI and the AI change the state.
 * Each system adds its variants here and its handler in src/systems/index.ts.
 */
export type Command =
  | { type: 'pass'; faction: FactionId }
  | { type: 'upgrade-building'; faction: FactionId; building: string }
  | { type: 'release-pokemon'; faction: FactionId; pokemonId: string }
  | { type: 'attempt-capture'; faction: FactionId; encounterId: string }
  | { type: 'skip-encounter'; faction: FactionId; encounterId: string }
  /** Replaces the training slots (playtest-2 T); assigned pokemon leave their squads. */
  | { type: 'set-training'; faction: FactionId; pokemonIds: string[] }
  /** Replaces the wanted species of one open node (empty list clears it, playtest-2 W). */
  | { type: 'set-wanted'; faction: FactionId; nodeId: NodeId; species: string[] }
  | { type: 'evolve'; faction: FactionId; pokemonId: string; into: string }
  | { type: 'upgrade-node'; faction: FactionId; nodeId: NodeId }
  /** A squad standing on the gym node challenges it with up to six of its members (R4). */
  | { type: 'challenge-gym'; faction: FactionId; gymId: string; squadId: string; tactic: BattleTactic; units: DeployOrder[] }
  /** One elite four member (index) or the champion, by one squad, as a single battle (playtest-2 L). */
  | { type: 'challenge-league'; faction: FactionId; opponent: LeagueOpponent; squadId: string; tactic: BattleTactic; units: DeployOrder[] }
  | { type: 'use-rare-candy'; faction: FactionId; pokemonId: string; count?: number }
  /** Phase 15: pick option `option` of a pending reward. */
  | { type: 'choose-reward'; faction: FactionId; rewardId: string; option: number }
  | { type: 'form-squad'; faction: FactionId; pokemonIds: string[] }
  | { type: 'set-squad'; faction: FactionId; squadId: string; pokemonIds: string[] }
  | { type: 'disband-squad'; faction: FactionId; squadId: string }
  | { type: 'move-squad'; faction: FactionId; squadId: string; to: NodeId }
  | { type: 'invade'; faction: FactionId; squadId: string; target: NodeId; tactic: BattleTactic; units: DeployOrder[] }
  | { type: 'challenge-boss'; faction: FactionId; bossId: string; squadId: string; tactic: BattleTactic; units: DeployOrder[] }
  /** Dev/demo: fight a sample army drawn from the faction's own encounter tables (T19). */
  | { type: 'mock-battle'; faction: FactionId; tactic: BattleTactic; units: DeployOrder[]; enemyLevel?: number }

export type TurnPhase = 'income' | 'events' | 'movement-battle' | 'stability-tension' | 'quests-victory'

/**
 * playtest-7 C6: what a decisive battle needs to be fought again exactly — the setup and the RNG
 * state it started from (simulateBattle is deterministic). Kept for capital battles and the player's own.
 */
export interface BattleReplay {
  setup: BattleSetup
  rng: RngState
  /** Codex #10 I2: the battle as it was fought (absent in replays saved before phase 14). */
  result?: { winner: 'attacker' | 'defender'; ticks: number; hash: string }
}

export type GameEvent =
  | { turn: number; type: 'game-started'; seed: number; playerFaction: FactionId }
  | { turn: number; type: 'command-accepted'; command: Command }
  | { turn: number; type: 'command-rejected'; command: Command; reason: string }
  /** playtest-7 C6: top-6 average level per faction at month end (the story screen's graph; older saves lack it). */
  | { turn: number; type: 'turn-ended'; top6?: Record<FactionId, number> }
  | { turn: number; type: 'income'; faction: FactionId; gained: Resources }
  | { turn: number; type: 'berry-shortage'; faction: FactionId; missing: number }
  | { turn: number; type: 'building-upgraded'; faction: FactionId; building: string; level: number }
  | { turn: number; type: 'node-upgraded'; faction: FactionId; nodeId: NodeId; level: number }
  | { turn: number; type: 'army-moved'; faction: FactionId; from: NodeId; to: NodeId }
  | { turn: number; type: 'gym-cleared'; faction: FactionId; gymId: string; leader: string; badges: number; auto: boolean }
  | { turn: number; type: 'league-challenge-failed'; faction: FactionId; stage: string; penalty: number }
  /** Hook for special bosses (phase 5): fired for every elite four member beaten. */
  | { turn: number; type: 'elite-four-member-defeated'; faction: FactionId; index: number; name: string }
  | { turn: number; type: 'elite-four-cleared'; faction: FactionId }
  | { turn: number; type: 'became-champion'; faction: FactionId; defeated: string }
  | { turn: number; type: 'pokemon-added'; faction: FactionId; pokemonId: string; species: string; level: number }
  | { turn: number; type: 'roster-full'; faction: FactionId; species: string }
  | { turn: number; type: 'pokemon-released'; faction: FactionId; pokemonId: string }
  | { turn: number; type: 'capture-succeeded'; faction: FactionId; species: string; level: number; pokemonId: string }
  | { turn: number; type: 'capture-failed'; faction: FactionId; species: string; level: number }
  | { turn: number; type: 'encounters-expired'; faction: FactionId; count: number }
  | { turn: number; type: 'level-up'; faction: FactionId; pokemonId: string; level: number }
  | { turn: number; type: 'evolved'; faction: FactionId; pokemonId: string; from: string; to: string }
  | { turn: number; type: 'battle-resolved'; kind: BattleKind; attacker: FactionId | null; defender: FactionId | null; winner: BattleSideId; reason: 'wipeout' | 'time-limit' }
  | { turn: number; type: 'squad-formed'; faction: FactionId; squadId: string; nodeId: NodeId }
  | { turn: number; type: 'squad-disbanded'; faction: FactionId; squadId: string; defeated: boolean }
  | { turn: number; type: 'squad-moved'; faction: FactionId; squadId: string; from: NodeId; to: NodeId }
  | { turn: number; type: 'squad-sailed'; faction: FactionId; squadId: string; from: NodeId; to: NodeId; arriveTurn: number }
  /** Public news: an invasion and its outcome. `champion` = the attacker was champion (non-champion → unrest, phase 5). */
  | { turn: number; type: 'invasion'; faction: FactionId; defender: FactionId | null; nodeId: NodeId; won: boolean; champion: boolean; garrison: boolean; replay?: BattleReplay }
  | { turn: number; type: 'node-captured'; faction: FactionId; nodeId: NodeId; from: FactionId | null }
  | { turn: number; type: 'capital-lost'; faction: FactionId; nodeId: NodeId; deadline: number }
  | { turn: number; type: 'capital-recovered'; faction: FactionId; nodeId: NodeId }
  | { turn: number; type: 'faction-defeated'; faction: FactionId }
  /** A fallen faction's remaining nodes pass to the holder of its capital (playtest-2 C). */
  | { turn: number; type: 'region-absorbed'; faction: FactionId; from: FactionId; nodes: NodeId[] }
  | { turn: number; type: 'stability-changed'; faction: FactionId; region: RegionId; from: number; to: number }
  | { turn: number; type: 'rebellion-started'; faction: FactionId; region: RegionId; nodeId: NodeId; group: string; defected: boolean }
  | { turn: number; type: 'rebellion-suppressed'; faction: FactionId; nodeId: NodeId; group: string; against: FactionId | null }
  | { turn: number; type: 'uprising-started'; kind: 'minor' | 'great'; nodes: NodeId[]; legend: string | null; tension: number }
  | { turn: number; type: 'uprising-ended'; faction: FactionId; tension: number }
  | { turn: number; type: 'legend-claimed'; faction: FactionId; species: string; via: string }
  | { turn: number; type: 'hideouts-appeared'; faction: FactionId; group: string; nodes: NodeId[] }
  | { turn: number; type: 'boss-appeared'; faction: FactionId; boss: string; nodeId: NodeId }
  | { turn: number; type: 'boss-defeated'; faction: FactionId; boss: string; item: string | null }
  | { turn: number; type: 'quest-step'; faction: FactionId; quest: string; step: number }
  | { turn: number; type: 'quest-completed'; faction: FactionId; quest: string; reward: string; substitute: boolean }
  /** Phase 15: a reward to pick, and what was received (pokemon, pokedollars). */
  | { turn: number; type: 'reward-offered'; faction: FactionId; rewardId: string; title: string }
  | { turn: number; type: 'reward-granted'; faction: FactionId; title: string; species: string[]; pokedollar: number }
  | { turn: number; type: 'game-ended'; reason: 'length-reached' | 'conquest' | 'defeat'; winner?: FactionId | null }
