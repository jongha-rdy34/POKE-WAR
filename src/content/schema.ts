/**
 * Content pack contract (module `content`). Everything static lives here;
 * GameState refers to it by id. Validated once at load time (system boundary).
 */
import { z } from 'zod'

export const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be a kebab-case slug')

export const TYPES = [
  'normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
] as const
export const PokemonType = z.enum(TYPES)
export type PokemonType = z.infer<typeof PokemonType>

/** PokeAPI growth-rate slugs. */
export const GrowthRate = z.enum(['slow', 'medium', 'fast', 'medium-slow', 'slow-then-very-fast', 'fast-then-very-slow'])

const LocalizedName = z.object({ ko: z.string().min(1), en: z.string().min(1) })
const Stage = z.union([z.literal(1), z.literal(2), z.literal(3)])

export const EvolutionLink = z.object({
  species: Slug,
  trigger: z.enum(['level', 'stone', 'trade', 'other']),
  minLevel: z.number().int().positive().optional(),
  item: Slug.optional(),
  /** Free-text PokeAPI condition for `other` (friendship, time of day…). */
  detail: z.string().optional(),
  /** Structured conditions of an `other` (level-up) evolution; SPEC 해결된 질문 9 maps them to game rules. */
  conditions: z.object({
    friendship: z.boolean().optional(),
    timeOfDay: z.enum(['day', 'night']).optional(),
    knownMove: Slug.optional(),
    heldItem: Slug.optional(),
    partySpecies: Slug.optional(),
  }).optional(),
})
export type EvolutionLink = z.infer<typeof EvolutionLink>

export const Species = z.object({
  id: Slug,
  dex: z.number().int().positive(),
  name: LocalizedName,
  types: z.array(PokemonType).min(1).max(2),
  baseStats: z.object({
    hp: z.number().int().positive(),
    attack: z.number().int().positive(),
    defense: z.number().int().positive(),
    spAttack: z.number().int().positive(),
    spDefense: z.number().int().positive(),
    speed: z.number().int().positive(),
  }),
  captureRate: z.number().int().min(0).max(255),
  /** Original gender ratio in eighths female (PokeAPI gender_rate); -1 = genderless. */
  genderRate: z.number().int().min(-1).max(8),
  growthRate: GrowthRate,
  isLegendary: z.boolean(),
  isMythical: z.boolean(),
  evolution: z.object({
    /** 1 = base form. */
    stage: Stage,
    /** Deepest stage reachable on this species' own branch (1 = does not evolve). */
    maxStage: Stage,
    from: Slug.nullable(),
    to: z.array(EvolutionLink),
  }),
  sprites: z.object({ front: z.url(), back: z.url().nullable(), frontShiny: z.url().nullable(), backShiny: z.url().nullable() }),
})
export type Species = z.infer<typeof Species>

/** Raw move facts from PokeAPI. Battle props (range, cooldown, area) are derived at load from balance. */
export const Move = z.object({
  id: Slug,
  name: LocalizedName,
  type: PokemonType,
  damageClass: z.enum(['physical', 'special', 'status']),
  power: z.number().int().positive().nullable(),
  accuracy: z.number().int().positive().nullable(),
  /** PokeAPI move-target slug (`selected-pokemon`, `all-opponents`, …). */
  target: Slug,
})
export type Move = z.infer<typeof Move>

/** type → class → [stage1, stage2, stage3] representative move ids (null = no move; nearest stage fills in). */
const StageRow = z.tuple([Slug.nullable(), Slug.nullable(), Slug.nullable()])
export const MovesByType = z.partialRecord(PokemonType, z.object({ physical: StageRow, special: StageRow }))
export type MovesByType = z.infer<typeof MovesByType>

export const MoveOverrides = z.object({
  /** Per-move battle-prop overrides (e.g. non-contact physical moves). */
  moves: z.record(Slug, z.object({
    contact: z.boolean().optional(),
    range: z.number().int().positive().optional(),
    cooldownTicks: z.number().int().positive().optional(),
    area: z.boolean().optional(),
    /** Dash to the target before hitting, invulnerable until the hit (Volt Tackle, SPEC-delta-partner-moves §3). */
    dash: z.boolean().optional(),
    /** Multiplies the derived cooldown (Volt Tackle: 1 / 1.5). */
    cooldownFactor: z.number().positive().optional(),
  })),
  /** Per-species signature moves that replace the type-table result. */
  species: z.record(Slug, z.array(Slug).min(1).max(2)),
  /** Moves that replace the species' moves once its faction is champion (partner Pikachu → Volt Tackle). */
  championSpecies: z.record(Slug, z.array(Slug).min(1).max(2)).optional(),
})
export type MoveOverrides = z.infer<typeof MoveOverrides>

export const ResourceDef = z.object({
  id: Slug,
  name: z.string().min(1),
  kind: z.enum(['common', 'specialty']),
})
export type ResourceDef = z.infer<typeof ResourceDef>

export const BuildingDef = z.object({
  id: Slug,
  name: z.string().min(1),
  description: z.string().min(1),
})
export type BuildingDef = z.infer<typeof BuildingDef>

export const RegionNode = z.object({
  id: Slug,
  name: z.string().min(1),
  kind: z.enum(['city', 'town', 'route', 'cave', 'landmark', 'island']),
  capital: z.boolean(),
  port: z.boolean(),
  /** Position on the world map (1000 × 600, self-drawn abstract map; plan-phase7 M1). Optional: missing → auto layout. */
  x: z.number().min(0).max(1000).optional(),
  /** Phase 14: the map grows downward for Sinnoh (height = lowest node + margin, at least 600). */
  y: z.number().min(0).max(1000).optional(),
})
export type RegionNode = z.infer<typeof RegionNode>

export const Edge = z.object({
  from: Slug,
  to: Slug,
  kind: z.enum(['land', 'sea']),
  /** false = design decision without a canon route (absent = based on the original games). */
  canon: z.boolean().optional(),
})
export type Edge = z.infer<typeof Edge>

export const Region = z.object({
  id: Slug,
  name: z.string().min(1),
  specialtyResource: Slug,
  trait: z.object({ id: Slug, name: z.string().min(1), description: z.string().min(1) }),
  nodes: z.array(RegionNode).min(1),
  /** Edges inside this region. Cross-region links live in connections.json. */
  edges: z.array(Edge),
})
export type Region = z.infer<typeof Region>

export const EncounterEntry = z.object({
  species: Slug,
  minLevel: z.number().int().min(1).max(100),
  maxLevel: z.number().int().min(1).max(100),
  weight: z.number().positive(),
}).refine(e => e.minLevel <= e.maxLevel, { message: 'minLevel must be <= maxLevel' })
export type EncounterEntry = z.infer<typeof EncounterEntry>

/** nodeId → encounter table. */
export const Encounters = z.record(Slug, z.array(EncounterEntry))
export type Encounters = z.infer<typeof Encounters>

const TrainerRule = z.object({
  id: Slug,
  name: z.string().min(1),
  description: z.string().min(1),
})

export const Trainer = z.object({
  id: Slug,
  region: Slug,
  /** Display name; protagonists use `names` per gender (sprite-only difference). */
  name: z.string().min(1),
  names: z.object({ male: z.string().min(1), female: z.string().min(1) }).optional(),
  role: z.enum(['protagonist', 'rival', 'villain', 'other']),
  /** Optional base node (must be in the trainer's region). Defaults to the region capital. */
  startNodeId: Slug.optional(),
  starters: z.object({
    /** Always given. */
    fixed: z.array(Slug),
    /** Player picks exactly one of these (empty = no choice). */
    choice: z.array(Slug),
  }),
  /** Ability and quest are data-only until the `trainers` module (phase 5). Numbers live in balance.json. */
  ability: TrainerRule,
  quest: TrainerRule.extend({ reward: z.array(Slug), notes: z.string().optional() }),
})
export type Trainer = z.infer<typeof Trainer>

/** Fixed initial formation row of an NPC member (P5R R6): front = melee/sturdy, mid = fast melee or support, back = ranged damage. */
export const FormationRow = z.enum(['front', 'mid', 'back'])
export type FormationRow = z.infer<typeof FormationRow>
/** Optional placement: a row, and optionally the exact grid row (y) inside it. */
const Placement = { row: FormationRow.optional(), y: z.number().int().min(0).max(15).optional() }

/** League team member: a species, one of several (seeded pick), or the counter to the player's starter. */
export const TeamEntry = z.union([
  Slug,
  z.object({ oneOf: z.array(Slug).min(1), ...Placement }).strict(),
  z.object({ counterStarter: z.record(Slug, Slug), ...Placement }).strict(),
  /** A fixed member, optionally with its shiny sprite (same stats; SPEC-delta-exp-gender §3) and a placement. */
  z.object({ species: Slug, shiny: z.literal(true).optional(), ...Placement }).strict(),
])
export type TeamEntry = z.infer<typeof TeamEntry>

const Tiers = z.object({
  early: z.array(Slug).min(1).max(6).optional(),
  mid: z.array(Slug).min(1).max(6).optional(),
  late: z.array(Slug).min(1).max(6).optional(),
}).refine(t => t.early || t.mid || t.late, { message: 'at least one tier' })

export const Gym = z.object({
  id: Slug,
  nodeId: Slug,
  leader: z.string().min(1),
  type: PokemonType,
  /** Badges needed before this gym opens (Viridian: 7). */
  unlockBadges: z.number().int().min(0).max(8),
  tiers: Tiers,
  /** Different leader when a given trainer leads the region (Viridian → Green for Giovanni). */
  leaderByTrainer: z.record(Slug, z.object({ leader: z.string().min(1), type: PokemonType, tiers: Tiers })).optional(),
})
export type Gym = z.infer<typeof Gym>

export const League = z.object({
  region: Slug,
  gyms: z.array(Gym).length(8),
  eliteFour: z.array(z.object({ name: z.string().min(1), team: z.array(TeamEntry).min(1).max(6) })).length(4),
  /** Champion per player trainer of this region (SPEC-start-and-league §4). */
  champions: z.record(Slug, z.object({ name: z.string().min(1), team: z.array(TeamEntry).min(1).max(6) })),
})
export type League = z.infer<typeof League>

const NonNeg = z.number().min(0)

export const Balance = z.object({
  game: z.object({
    lengths: z.object({ short: z.number().int().positive(), standard: z.number().int().positive() }),
    monthsPerYear: z.number().int().positive(),
  }),
  start: z.object({ resources: z.record(Slug, NonNeg) }),
  /** Grid battle tuning (spec/SPEC-battle.md). */
  battle: z.object({
    ticksPerSecond: z.number().int().positive(),
    grids: z.record(z.enum(['war', 'league', 'mock']), z.object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      deployColumns: z.number().int().positive(),
      maxUnits: z.number().int().positive(),
      tickLimit: z.number().int().positive(),
    })),
    /** Fixed ticks between move actions; tiles per action by base-speed band (ascending minSpeed). */
    movement: z.object({
      stepTicks: z.number().int().positive(),
      speedBands: z.array(z.object({ minSpeed: z.number().int().min(0), tiles: z.number().int().positive() })).min(1),
    }),
    stab: z.number().positive(),
    /** Global damage multiplier: paces battle length (SPEC-battle §7, bench target 300–600 ticks). */
    damageScale: z.number().positive(),
    /** Damage multiplier by the move's range band (SPEC-delta-balance-capture §2). */
    rangeBand: z.object({ melee: z.number().positive(), mid: z.number().positive(), long: z.number().positive() }),
    rollMin: z.number().min(0).max(1),
    useAccuracy: z.boolean(),
    areaRadius: z.number().int().min(0),
    areaMultiplier: z.number().positive(),
    roles: z.record(z.enum(['assault', 'hold', 'rear']), z.object({ dealt: z.number().positive(), taken: z.number().positive() })),
    /** Hold units do not advance more than this many columns past their deploy zone. */
    holdAdvance: z.number().int().min(0),
    /**
     * Role per formation row (plan-phase6 A4). Mid splits by reach: melee skirmishers / ranged support.
     * Head decision (6B): front assault, mid melee assault, mid ranged hold, back rear.
     */
    formationRoles: z.object({ front: z.enum(['assault', 'hold', 'rear']), midMelee: z.enum(['assault', 'hold', 'rear']), midRanged: z.enum(['assault', 'hold', 'rear']), back: z.enum(['assault', 'hold', 'rear']) }),
    tactics: z.record(z.enum(['aggressive', 'defensive', 'type-advantage', 'preserve']), z.object({ dealt: z.number().positive(), taken: z.number().positive() })),
    preserveHpThreshold: z.number().min(0).max(1),
    exp: z.object({
      /** Levels' worth of exp per knocked-out enemy (at the receiver's current level). */
      perKnockOut: NonNeg,
      /** Enemy `floorAt`+ levels below the receiver → ×floor; linear in between (SPEC-delta-exp-gender §1). */
      levelDiff: z.object({ floorAt: z.number().int().positive(), floor: z.number().min(0).max(1) }),
      kindMultiplier: z.record(z.enum(['war', 'league', 'mock']), NonNeg),
      maxLevelsPerBattle: z.number().int().positive(),
      /** Higher per-battle level cap for low levels (first-year acceleration). */
      lowLevelCap: z.object({ belowLevel: z.number().int().positive(), levels: z.number().int().positive() }),
      /** Lower per-battle level cap from this level (SPEC-delta-partner-moves §1). */
      highLevelCap: z.object({ fromLevel: z.number().int().positive(), levels: z.number().int().positive() }),
      /** Exp multiplier by game length: short 24 / standard 36 / long unlimited (CX6; default 1.0). */
      expRateByLength: z.object({ short: NonNeg, standard: NonNeg, long: NonNeg }),
    }),
    /** World-tension counters (effects in phase 5). */
    tension: z.object({ perBattle: NonNeg, perFainted: NonNeg, /** Per battle with a legendary on any side (SPEC, T7). */ perLegendBattle: NonNeg }),
  }),
  economy: z.object({
    /** Common resources produced by every owned node each month. */
    nodeYield: z.record(Slug, NonNeg),
    /** Specialty resource of the node's region per owned node (fractional; summed per faction, then floored). */
    specialtyPerNode: NonNeg,
    stability: z.object({
      /** Hook value until the unrest module lands (phase 5). */
      start: z.number().min(0).max(100),
      lowThreshold: z.number().min(0).max(100),
      /** Production cut below lowThreshold (0.25 = −25%). */
      lowPenalty: z.number().min(0).max(1),
    }),
    upkeep: z.object({ berriesPerPokemon: NonNeg }),
  }),
  /**
   * Per building: badges needed to build, cost of each level (index 0 = level 1;
   * array length = max level) and one effect value per level. What the effect
   * means is defined by the system that reads it (see src/systems/economy/buildings.ts).
   */
  buildings: z.record(Slug, z.object({
    unlockBadges: z.number().int().min(0),
    costs: z.array(z.record(Slug, NonNeg)).min(1),
    effect: z.array(z.number()).min(1),
  }).refine(b => b.costs.length === b.effect.length, { message: 'costs and effect must have one entry per level' })),
  moves: z.object({
    /** Tiles. contact physical = melee, non-contact physical = mid, special = long. */
    range: z.object({ melee: z.number().int().positive(), mid: z.number().int().positive(), long: z.number().int().positive() }),
    cooldown: z.object({
      baseTicks: z.number().int().positive(), ticksPerPower: NonNeg, minTicks: z.number().int().positive(),
      /** Cooldown multiplier per range band (SPEC-delta-partner-moves §4, option B). */
      bandFactor: z.object({ melee: z.number().positive(), mid: z.number().positive(), long: z.number().positive() }),
    }),
    /** PokeAPI targets that make a move an area move. */
    areaTargets: z.array(Slug),
  }),
  /** SPEC-delta-playtest3 D1: exp multiplier for AI pokemon (battles, training, rare candy) by difficulty. */
  difficulty: z.object({ aiExp: z.object({ easy: z.number().positive(), normal: z.number().positive(), hard: z.number().positive() }) }),
  roster: z.object({
    /** SPEC-delta-playtest2 T: training slots = training-ground level × slotsPerLevel, at most maxSlots. */
    training: z.object({
      slotsPerLevel: z.number().int().min(0),
      maxSlots: z.number().int().min(0),
      /** SPEC-delta-playtest3 D3: turns a trainee takes to reach the main team's average, per training-ground level. */
      catchUpTurns: z.array(z.number().int().positive()).min(1),
      /** Pokemon in the main team whose average is the catch-up target. */
      teamSize: z.number().int().positive(),
    }),
    /** Recommended squad (playtest-2 UI A): levels a candidate loses per picked member sharing one of its types. */
    recommendTypePenalty: NonNeg,
    /** Fixed individual value / effort value for every pokemon (SPEC: IV·EV 고정). */
    iv: z.number().int().min(0).max(31),
    ev: z.number().int().min(0).max(252),
    starterLevel: z.number().int().min(1).max(100),
    baseCap: z.number().int().positive(),
    capPerBadge: z.number().int().min(0),
    /** Resource spent by use-rare-candy: one unit = exp to the next level. */
    rareCandyResource: Slug,
  }),
  capture: z.object({
    /** Chance per faction per month of one extra guaranteed-capture encounter. */
    guaranteedEventChance: z.number().min(0).max(1),
    /** SPEC-delta-playtest2 W: wanted species per node and their draw weight multiplier. */
    wantedMax: z.number().int().min(0),
    wantedWeight: z.number().positive(),
    /** playtest-7 C1: share (%) of a node's table each gift or fossil pokemon takes (content/gift-encounters.json). */
    giftEncounterPercent: z.number().min(0).max(20),
    /**
     * SPEC-delta-playtest1 R2: wild level = the faction's top-6 average + an offset drawn from
     * [offset0, offset1]; with tailChance the offset comes from [tail0, tail1] instead (a strong one).
     */
    wild: z.object({
      offset: z.tuple([z.number().int(), z.number().int()]),
      tailChance: z.number().min(0).max(1),
      tail: z.tuple([z.number().int(), z.number().int()]),
    }),
    /**
     * SPEC-delta-balance-capture §5: p = (floor + (ceiling − floor) × captureRate/255) × ballModifier
     * × (1 + region captureBonus) + friendly-shop level × shopBonusPerLevel, capped at 1.
     */
    floor: z.number().min(0).max(1),
    ceiling: z.number().min(0).max(1),
    ballModifier: z.number().positive(),
    shopBonusPerLevel: NonNeg,
    /** Node level 1 → 2 → … costs; a level-N node gives N encounters a month. Length + 1 = max level. */
    nodeLevelCosts: z.array(z.record(Slug, NonNeg)),
  }),
  evolution: z.object({
    /** Resource consumed by stone evolutions (Hoenn specialty). */
    stoneResource: Slug,
    stoneCost: z.number().int().positive(),
    /** Expensive fallback when no stone is available. */
    stoneAlternativePokedollar: z.number().int().positive(),
    /** playtest-7 C3: the stone alternative gets this much cheaper per research-lab level (1500 → 500 at Lv5). */
    stoneAlternativeDiscountPerResearchLevel: z.number().int().min(0),
    /** Trade evolution via the exchange building: cost × exchange effect (discount by level). */
    tradePokedollar: z.number().int().positive(),
    /** Friendship evolutions (SPEC 해결된 질문 9): months held ≥ max(min, base − perLevel × research-lab level). */
    friendshipBaseMonths: z.number().int().min(0),
    friendshipMinMonths: z.number().int().min(0),
    friendshipMonthsPerResearchLevel: z.number().min(0),
    /** Level a friendship evolution also needs (none of them has its own level condition). */
    friendshipMinLevel: z.number().int().min(1).max(100),
    /** Which calendar months count as day; the others are night (time-of-day evolutions). */
    dayMonths: z.enum(['odd', 'even']),
    /** Level that replaces known-move, held-item and party-species conditions. */
    conditionLevel: z.number().int().min(1).max(100),
  }),
  recovery: z.object({
    /** Monthly HP recovery as a fraction of max HP (pokemon-center effect is added). */
    monthlyRate: z.number().min(0).max(1),
  }),
  league: z.object({
    /** Gym tiers by the challenger's badge count, with the level range of the team (SPEC-start-and-league §3). */
    tiers: z.array(z.object({ id: z.enum(['early', 'mid', 'late']), maxBadges: z.number().int().min(0), levels: z.tuple([z.number().int(), z.number().int()]) })).length(3),
    eliteFourLevels: z.tuple([z.number().int(), z.number().int()]),
    championLevels: z.tuple([z.number().int(), z.number().int()]),
    gymReward: z.record(Slug, NonNeg),
    /** Fraction of pokedollars lost on a failed challenge. */
    failPenaltyPokedollar: z.number().min(0).max(1),
    /** SPEC-delta-playtest4 E1: share of the fighters' average exp that squad members left out of a gym / special boss battle get. */
    benchExpShare: z.number().min(0).max(1),
    /** Tiles the trainer's main party (본대) moves per month inside own territory. */
    armyMovesPerMonth: z.number().int().positive(),
  }),
  /** Squads, invasions, garrisons and victory (phase 4C, `conquest`). */
  conquest: z.object({
    squadCap: z.object({ base: z.number().int().positive(), eliteFour: z.number().int().positive(), champion: z.number().int().positive() }),
    maxSquadSize: z.number().int().positive(),
    /** Months a voyage between regions takes (Hoenn trait: regions.hoenn.seaTravelTurnReduction). */
    seaTravelTurns: z.number().int().positive(),
    /** Defenders when no squad stands at the node: species from the node's encounter table. */
    garrison: z.object({ size: z.number().int().positive(), capitalSize: z.number().int().positive(), levelRatio: z.number().positive() }),
    /** Months to retake a lost capital before defeat. */
    capitalRecoveryTurns: z.number().int().positive(),
    score: z.object({ perNode: NonNeg, perSpecies: NonNeg, perBadge: NonNeg }),
  }),
  /** Stability and rebels (phase 5A, `unrest`). Monthly changes per faction × region. */
  unrest: z.object({
    /** Stability of a region when a faction first takes a node there. */
    occupiedStart: z.number().min(0).max(100),
    monthly: z.object({
      /** Per occupied node (averaged over the region); trainer abilities may override for ports / non-ports. */
      occupiedDecay: NonNeg,
      /** Occupied node with a squad of the faction stationed there (user decision). */
      garrisonedDecay: NonNeg,
      berryShortage: NonNeg,
      nonChampionInvasion: NonNeg,
      leagueWin: NonNeg,
      peaceful: NonNeg,
    }),
    rebelThreshold: z.number().min(0).max(100),
    defectThreshold: z.number().min(0).max(100),
    rebels: z.object({ size: z.number().int().positive(), levelRatio: z.number().positive(), suppressBonus: NonNeg }),
  }),
  /** World tension uprisings (phase 5B, `unrest` ②). */
  uprising: z.object({
    minorThreshold: z.number().min(0).max(100),
    greatThreshold: z.number().min(0).max(100),
    /** Tension relief when every uprising force is put down. */
    suppressRelief: NonNeg,
    /** Months after an uprising force appears during which it imposes a truce (SPEC-delta-playtest2 U). */
    truceMonths: z.number().int().min(0),
    /** playtest-6 D7: no new uprising for this many months after the last one is put down. */
    cooldownMonths: z.number().int().min(0),
    minor: z.object({ size: z.number().int().positive(), levelRatio: z.number().positive() }),
    great: z.object({ nodes: z.number().int().positive(), size: z.number().int().positive(), levelRatio: z.number().positive(), legendLevelBonus: z.number().int() }),
  }),
  /** Trainer quests and special bosses (phase 5C). */
  quests: z.object({
    /** Special boss team levels (spread like elite four teams). */
    bossLevels: z.tuple([z.number().int().min(1).max(100), z.number().int().min(1).max(100)]),
    /** Hideout forces of forced events: faction top-6 level × ratio, this many units per node. */
    hideout: z.object({ size: z.number().int().positive(), levelRatio: z.number().positive() }),
    /** Rare candies given instead of a legend that is already claimed (T6). */
    substituteRareCandy: z.number().int().min(0),
    /** Level of a quest-reward legend. */
    rewardLevel: z.number().int().min(1).max(100),
    /** playtest-5 R1: super legends from quests (Mewtwo, Ho-Oh, Lugia, Groudon, Kyogre, Rayquaza). */
    questRewardLevel: z.number().int().min(1).max(100),
  }),
  /** Region trait tuning, keyed by region id. Interpreted by the owning systems. */
  regions: z.record(Slug, z.record(z.string(), z.number())),
  /** Trainer ability/quest tuning, keyed by trainer id. Interpreted by the `trainers` module. */
  trainers: z.record(Slug, z.record(z.string(), z.number())),
  /** AI factions (plan-phase6). */
  ai: z.object({
    /** Phase 15: the predicted win chance at which the AI takes a one-shot boss (Creator's Trial; rewards follow knockouts). */
    oneShotBossChance: z.number().min(0).max(1),
    /** Win-chance curve steepness: p = 1 / (1 + ratio^-sharpness). */
    sharpness: z.number().positive(),
    /** Share of its damage a short-reach unit with the hold role is expected to deal (it waits). */
    holdMeleeFactor: z.number().min(0).max(1),
    /** Estimates inside [lo, hi] get one real mock run (A3). */
    mockBand: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
    /** Mock runs per AI faction per month. */
    mockPerTurn: z.number().int().min(0),
    /** Fight only at or above this predicted win chance (A3), per battle class (league: one elite four member or the champion). */
    thresholds: z.object({ gym: z.number().min(0).max(1), league: z.number().min(0).max(1), boss: z.number().min(0).max(1), war: z.number().min(0).max(1) }),
    /** Planned actions per AI faction per month (A1). */
    actionsPerMonth: z.number().int().positive(),
    /** Candidates below this utility are ignored. */
    minUtility: z.number().min(0),
    /** A7a: every domain's floor share of money (and its first action each month). */
    domainFloor: z.number().min(0).max(0.2),
    /** A7a: no domain takes more than this share of a month's action slots. */
    maxDomainShare: z.number().min(0).max(1),
    /** A7b: this many losses in a row in one battle class raise its threshold by cautiousBonus. */
    lossStreak: z.number().int().positive(),
    /** A7b: added to that class's threshold after such a streak (war: 0.6 → 0.75), until a win. */
    cautiousBonus: z.number().min(0).max(1),
    /** Months without any battle after which reinforcement (training, recovery) becomes urgent. */
    stallMonths: z.number().int().positive(),
    /** Gym threshold relief while stalled and not cautious (a lost battle still pays experience). */
    stallRelief: z.number().min(0).max(1),
    /**
     * SPEC-delta-playtest3 D2: defending. Invasions that retake own-region nodes or strike enemy squads
     * inside or next to our territory use `threshold` instead of the war threshold; reinforcing a
     * threatened node has `utility`.
     */
    defense: z.object({ threshold: z.number().min(0).max(1), utility: z.number().min(0).max(1) }),
    /** A7b: months after such a loss in which that class is not fought (reinforce instead). */
    cooldownMonths: z.number().int().min(0),
    /** A7c: each upgrade of the same building / node within investWindow months multiplies its utility by investDiminish. */
    investWindow: z.number().int().positive(),
    investDiminish: z.number().min(0).max(1),
    /** A6: an occupied region below this stability keeps a squad standing in it. */
    garrisonBelow: z.number().min(0).max(100),
    /** A7: trainer leanings per domain (economy, power, league, military, quest; default 1). */
    trainerWeights: z.record(Slug, z.partialRecord(z.enum(['economy', 'power', 'league', 'military', 'quest']), z.number().positive())),
  }),
})
export type Balance = z.infer<typeof Balance>

export const Connections = z.array(Edge)

/** A rebel group (phase 5A): rises in its region; trainer filters swap groups (Giovanni → Kanto resistance). */
export const RebelGroup = z.object({
  id: Slug,
  name: z.string().min(1),
  region: Slug,
  /** Only when the region's faction is led by one of these trainers. */
  onlyTrainers: z.array(Slug).optional(),
  /** Never when the region's faction is led by one of these trainers. */
  excludeTrainers: z.array(Slug).optional(),
  species: z.array(Slug).min(1),
})
export type RebelGroup = z.infer<typeof RebelGroup>

/** Legendary pokemon roles (phase 5B/5C): uprising leaders and quest rewards (registry: one of each). */
export const Legends = z.object({
  /** Ownerless legends that may lead a great uprising (not quest rewards). */
  uprisingCandidates: z.array(Slug).min(1),
  /** Red's champion reward: a guaranteed capture of one of these not yet claimed (T5). */
  championCapture: z.array(Slug).default([]),
  /** Phase 14 N8: legends that belong to one region; a game without that region does not use them. */
  regional: z.record(Slug, z.array(Slug)).default({}),
})
export type Legends = z.infer<typeof Legends>

/** Special boss NPC (phase 5C, plan T1/T2): independent of the factions; fixed node, or a seeded node of the questing faction's region. */
export const SpecialBoss = z.object({
  id: Slug,
  name: z.string().min(1),
  nodeId: Slug.optional(),
  team: z.array(TeamEntry).min(1).max(6),
  /** Quest item the winner receives (e.g. Archie drops the red orb). */
  drops: Slug.optional(),
  /** Phase 15: every member at the challenger's top-6 average + this (max 100), instead of quests.bossLevels. */
  levelOffset: z.number().int().optional(),
  /** Phase 15 T2: beating this boss goes straight on to that boss (HP carries over, like a league run). */
  then: Slug.optional(),
  /** Phase 15 T1: where it appears when `nodeId` is unset — a seeded non-capital node of the faction's region (default) or of any region. */
  placement: z.enum(['own-region', 'anywhere']).default('own-region'),
  /** Decision 2026-12-07: a fixed region whose non-capital nodes it appears on (the Creator's Trial: Sinnoh). */
  region: Slug.optional(),
  /** Phase 15 T1: challenged by a squad standing on the node (default) or next to it (land or sea). */
  approach: z.enum(['on-node', 'adjacent']).default('on-node'),
  /** Phase 15 T1: one battle only — won or lost, the step is done and `trial` rewards follow the knockouts. */
  oneShot: z.boolean().default(false),
  /** Phase 15 T1/T2: the species this boss battle hands out (quest reward level = its battle level). */
  rewardSpecies: Slug.optional(),
})
export type SpecialBoss = z.infer<typeof SpecialBoss>

/** One quest step; steps complete in order (a step already satisfied completes at once). */
export const QuestStep = z.discriminatedUnion('type', [
  z.object({ type: z.literal('forced-hideouts'), group: Slug, nodes: z.array(Slug).min(1) }),
  z.object({ type: z.literal('elite-four-any') }),
  z.object({ type: z.literal('elite-four-cleared') }),
  z.object({ type: z.literal('champion') }),
  z.object({ type: z.literal('research-lab') }),
  z.object({ type: z.literal('defeat-bosses'), bosses: z.array(Slug).min(1) }),
  z.object({ type: z.literal('offer-item'), item: Slug }),
])
export type QuestStep = z.infer<typeof QuestStep>

/** A trainer quest (plan R-3): steps → legendary reward (registry; substitute when already claimed). */
export const Quest = z.object({
  id: Slug,
  trainer: Slug,
  name: z.string().min(1),
  /** The legend it rewards; absent when the reward is picked (phase 15: Creator's Trial). */
  reward: Slug.optional(),
  steps: z.array(QuestStep).min(1),
})
export type Quest = z.infer<typeof Quest>

/**
 * Legend and super-legend signature moves (phase 12, design 10 B-4/B-5). Numbers are the user's
 * draft as is; the engine combines these primitives (P1 shape, P2 power, P7 rush / vanish, P8
 * channel / delay; P3–P6 effects in L4). A `{ ref }` entry keeps an existing move.
 * Directions (P9): "front" is +x for the attacker and −x for the defender; shapes are clipped to the grid.
 */
export const MoveShape = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('single') }),
  /** n×n around the user (odd: centred; even: from the user's cell forward and down). */
  z.object({ kind: z.literal('self-square'), size: z.number().int().min(1) }),
  /** From the cell in front: `length` columns forward × `width` rows centred on the user's row. */
  z.object({ kind: z.literal('front-rect'), length: z.number().int().min(1), width: z.number().int().min(1) }),
  /** n×n around the target (odd: centred; even: from the target's cell forward and down). */
  z.object({ kind: z.literal('target-square'), size: z.number().int().min(1) }),
  /** The user's column and the columns either side (`width` columns), full height (Registeel's guard). */
  z.object({ kind: z.literal('self-columns'), width: z.number().int().min(1) }),
  /** From the target's cell: `length` columns forward × `width` rows centred on its row ("사거리 3, 2×3"). */
  z.object({ kind: z.literal('target-rect'), length: z.number().int().min(1), width: z.number().int().min(1) }),
  /** A straight line from the user through the target to the grid edge; hits the first `pierce` enemies. */
  z.object({ kind: z.literal('line'), pierce: z.number().int().min(1) }),
  /** The target and the next nearest enemies in range, `count` in all. */
  z.object({ kind: z.literal('multi-target'), count: z.number().int().min(1) }),
  /** Every enemy on the field, or the `count` nearest. */
  z.object({ kind: z.literal('all-enemies'), count: z.number().int().min(1).optional() }),
  /** One random cell holding an enemy (battle RNG). */
  z.object({ kind: z.literal('random-cell') }),
])
export type MoveShape = z.infer<typeof MoveShape>

export const LegendMoveDef = z.object({
  id: Slug,
  name: z.string().min(1),
  type: PokemonType,
  class: z.enum(['physical', 'special', 'status']),
  /** null: no damage (status moves). */
  power: z.number().int().min(1).nullable(),
  /** Tiles; 'inf' reaches the whole grid; null: the shape decides (self-centred and front shapes). */
  range: z.union([z.number().int().min(0), z.literal('inf')]).nullable(),
  accuracy: z.number().int().min(1).max(100).nullable().default(null),
  shape: MoveShape.default({ kind: 'single' }),
  /** P2: power = hpPower × current HP / max HP (Water Spout). */
  hpPower: z.number().int().min(1).optional(),
  /** P7 rush: from up to `range` tiles straight next to the target, then hit; `pierce` also hits enemies on the way. */
  rush: z.object({ pierce: z.boolean().default(false), to: z.enum(['target', 'rearmost']).default('target') }).optional(),
  /** Phase 15 T4: effectiveness is always ×1 (no type chart, immunities included; STAB still applies). */
  ignoreTypes: z.boolean().optional(),
  /** Phase 15 T5: after the move the user takes no damage and no stun, taunt or debuff for this many ticks (still targetable). */
  invulnerableTicks: z.number().int().min(1).optional(),
  /** P7 vanish: untargetable for this many ticks, then reappear next to the target and hit. */
  vanishTicks: z.number().int().min(1).optional(),
  /** P8 channel: `hits` hits `interval` ticks apart (the first at once); the user does nothing else meanwhile. */
  channel: z.object({ hits: z.number().int().min(1), interval: z.number().int().min(1) }).optional(),
  /** P8 delay: the cells are marked now and hit this many ticks later. */
  delayTicks: z.number().int().min(1).optional(),
  /** P3: everyone hit cannot act for this many ticks. */
  stun: z.object({ ticks: z.number().int().min(1) }).optional(),
  /** P6: everyone hit targets only the user for this many ticks. */
  taunt: z.object({ ticks: z.number().int().min(1) }).optional(),
  /**
   * P5: damage dealt / taken ±% for `ticks`, on everyone hit, the user, or the allies on the shape's
   * cells (self-centred shapes; the user included). A second one of the same kind and stat refreshes it.
   */
  statuses: z.array(z.object({
    kind: z.enum(['buff', 'debuff']),
    stat: z.enum(['dealt', 'taken']),
    value: z.number().min(-0.95).max(5),
    ticks: z.number().int().min(1),
    to: z.enum(['hits', 'self', 'allies']),
  })).default([]),
  /** P4: heal this share of max HP — the user, the allies on the shape's cells, or the one ally in range with the lowest HP share. */
  heal: z.object({ percent: z.number().positive().max(1), to: z.enum(['self', 'allies', 'lowest-ally', 'all-allies']) }).optional(),
  /** Overrides the cooldown formula. */
  cooldownTicks: z.number().int().min(1).optional(),
})
export type LegendMoveDef = z.infer<typeof LegendMoveDef>
export const LegendMoveEntry = z.union([z.object({ ref: Slug }), LegendMoveDef])
export type LegendMoveEntry = z.infer<typeof LegendMoveEntry>
/** species → its moves in battle (replaces the species' usual moves). */
export const LegendMoves = z.record(Slug, z.array(LegendMoveEntry).min(1))
export type LegendMoves = z.infer<typeof LegendMoves>

/** Phase 15 T1: rewards the receiver picks (content/rewards.json). */
const RewardSlot = z.object({ pool: z.array(Slug).min(1), pick: z.number().int().min(1), level: z.number().int().min(1).max(100).nullable() })
export type RewardSlot = z.infer<typeof RewardSlot>
export const Rewards = z.object({
  notice: z.string().optional(),
  substitutePokedollar: z.number().int().min(0),
  /** trainer id → stages by top-6 average (each received once). */
  milestones: z.record(Slug, z.array(z.object({
    atTop6: z.number().int().min(1).max(100),
    title: z.string().min(1),
    pokedollar: z.number().int().min(0).optional(),
    alternatives: z.array(z.array(RewardSlot)).optional(),
  }))).default({}),
  /** one-shot boss id → reward alternatives by the number of its members knocked out (index). */
  trials: z.record(Slug, z.object({ title: z.string().min(1), byKnockouts: z.array(z.array(z.array(RewardSlot))) })).default({}),
})
export type Rewards = z.infer<typeof Rewards>
