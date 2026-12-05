/**
 * Headless AI-only simulation (plain Node, no DOM).
 *   npm run sim -- --seed 42 --turns 36 [--length 24|36|unlimited] [--check-determinism] [--json]
 *                  [--report levels] [--badges N] [--mock-battles N]
 *   npm run sim -- --battle-bench [--battles 200]
 *   npm run sim -- --legend-bench [--battles 200]   (phase 12: legend and signature moves A/B)
 *   npm run sim -- --ai-accuracy [--battles 200]   (AI-2: predicted vs real battle outcomes)
 *   npm run sim -- --seeds 10 [--seed 1] [--turns 36]   (phase 6 AI report over many games, A7d)
 * --mock-battles N: each AI faction fights N mock battles per month against the reference
 *            opponent curve of SPEC-battle §10 (stand-in for the league schedule until phase 4).
 * --mock-enemy reference | ahead:N — opponent level = reference curve, or min(reference, team avg + N)
 *            (a team that picks fights it can win, as a player would).
 * --badges N gives every faction N badges at start (the league arrives in phase 4) so
 *            badge-gated buildings such as the training ground can be measured.
 * Invariants checked every turn: resources >= 0, roster <= cap.
 */
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { playAiTurn } from '../src/ai/index.ts'
import { DOMAINS, type TraceEntry } from '../src/ai/plan.ts'

/** Share of planned AI actions per domain and faction (A7d). */
function domainShares(trace: readonly TraceEntry[]): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {}
  for (const f of [...new Set(trace.map(t => t.faction))].sort()) {
    const mine = trace.filter(t => t.faction === f)
    out[f] = Object.fromEntries(DOMAINS.map(d => [d, Math.round((mine.filter(t => t.domain === d).length / mine.length) * 1000) / 1000]))
  }
  return out
}
import { parseContentPack, type ContentPack } from '../src/content/load.ts'
import { serialize } from '../src/core/serialize.ts'
import type { GameLength, GameState } from '../src/core/types.ts'
import { advanceMonth, newGame } from '../src/systems/index.ts'
import { monthlyEncounterSlots } from '../src/systems/roster/capture.ts'
import { rosterCap, rosterCount } from '../src/systems/roster/pokemon.ts'
import { bench, physicalVsSpecial } from './lib/battle-bench.ts'
import { formationBench } from './lib/formation-bench.ts'
import { legendBench } from './lib/legend-bench.ts'
import { aiAccuracy } from './lib/ai-accuracy.ts'
import { gameMetrics, printReport, type GameMetrics } from './lib/ai-report.ts'
import { readContentDir } from './lib/read-content.ts'
import { saveIssues } from '../src/systems/save.ts'
import { createRng } from '../src/core/rng.ts'

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '42' },
    turns: { type: 'string', default: '36' },
    length: { type: 'string', default: '36' },
    content: { type: 'string', default: 'content' },
    badges: { type: 'string', default: '0' },
    report: { type: 'string' },
    'battle-bench': { type: 'boolean', default: false },
    /** X1 (playtest-3 D5): formation and tactic A/B bench. */
    'formation-bench': { type: 'boolean', default: false },
    'legend-bench': { type: 'boolean', default: false },
    'ai-accuracy': { type: 'boolean', default: false },
    battles: { type: 'string', default: '200' },
    'mock-battles': { type: 'string', default: '0' },
    'mock-enemy': { type: 'string', default: 'reference' },
    'check-determinism': { type: 'boolean', default: false },
    seeds: { type: 'string' },
    json: { type: 'boolean', default: false },
    /** D1 calibration: overrides balance.difficulty.aiExp.normal (AI-only games use normal). */
    'ai-exp': { type: 'string' },
  },
})

const seed = Number(values.seed)
const seedArg = seed
const turns = Number(values.turns)
const badges = Number(values.badges)
const length: GameLength = values.length === 'unlimited' ? 'unlimited' : (Number(values.length) as 24 | 36)
if (!Number.isInteger(seed) || !Number.isInteger(turns) || turns < 0) throw new Error('--seed and --turns must be integers')
if (length !== 'unlimited' && length !== 24 && length !== 36) throw new Error('--length must be 24, 36 or unlimited')
if (!Number.isInteger(badges) || badges < 0 || badges > 8) throw new Error('--badges must be 0..8')

const loadStart = performance.now()
const parsed = parseContentPack(readContentDir(values.content))
const content = values['ai-exp'] === undefined ? parsed
  : { ...parsed, balance: { ...parsed.balance, difficulty: { aiExp: { ...parsed.balance.difficulty.aiExp, normal: Number(values['ai-exp']) } } } }
const loadMs = performance.now() - loadStart

if (values['legend-bench']) {
  // phase 12: legend A/B (common vs legend with ordinary moves vs legend with signature moves), paired.
  const n = Number(values.battles)
  const rows = legendBench(content, createRng(seed), n)
  const pt = (x: number) => `${(x * 100).toFixed(1)}%`
  const d = (x: number, ci: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}pt [${((x - ci) * 100).toFixed(1)}, ${((x + ci) * 100).toFixed(1)}]`
  console.log(`legend A/B bench · war 10:10 · Lv50 · ${n} paired trials per legend (seed ${seed})`)
  console.table(Object.fromEntries(rows.map(r => [content.species[r.legend]?.name.ko ?? r.legend, { '일반 포켓몬': pt(r.without), '전설(일반 기술)': pt(r.plain), '전설(전용 기술)': pt(r.moves), '전설 효과': d(r.legendDelta, r.legendCi), '전용 기술 효과': d(r.movesDelta, r.movesCi), 'AI 예측 적중': pt(r.accuracy), '(기술 무시)': pt(r.naive) }])))
  process.exit(0)
}
if (values['formation-bench']) {
  const n = Number(values.battles)
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`
  for (const kind of ['war', 'league'] as const) {
    const rows = formationBench(content, createRng(seed), n, kind)
    if (values.json) { console.log(JSON.stringify({ kind, rows })); continue }
    console.log(`X1 formation / tactic A/B · ${kind} · ${n} trials (same species, Lv40, same defender and battle seed per trial)`)
    const pt = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}`
    console.table(Object.fromEntries(rows.map(r => [r.label, { 'win rate': pct(r.winRate), 'vs recommended (paired)': `${pt(r.delta)}pt`, '95% interval': `[${pt(r.delta - r.ci95)}, ${pt(r.delta + r.ci95)}]` }])))
  }
  process.exit(0)
}

if (values['battle-bench']) {
  const n = Number(values.battles)
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`
  const war = bench(content, createRng(seed), 'war', n)
  const league = bench(content, createRng(seed + 1), 'league', n)
  const pvs = physicalVsSpecial(content, createRng(seed + 2), n)
  const report = { seed, war, league, physicalVsSpecial: pvs }
  if (values.json) console.log(JSON.stringify(report))
  else {
    console.log(`battle bench · seed ${seed} · ${n} random battles per kind (species non-legendary, Lv30–50, random roles/tactics/cells)`)
    console.table({
      war: { ms_avg: war.msAvg.toFixed(2), ms_max: war.msMax.toFixed(2), time_limit: pct(war.timeLimitRate), avg_ticks: war.avgTicks.toFixed(0), attacker_wins: pct(war.attackerWinRate) },
      league: { ms_avg: league.msAvg.toFixed(2), ms_max: league.msMax.toFixed(2), time_limit: pct(league.timeLimitRate), avg_ticks: league.avgTicks.toFixed(0), attacker_wins: pct(league.attackerWinRate) },
    })
    console.log(`physical-only vs special-only armies (10:10 war, sides alternate): physical wins ${pct(pvs.physicalWinRate)} · pools ${pvs.physicalSpecies} / ${pvs.specialSpecies} species`)
  }
  process.exit(0)
}

if (values['ai-accuracy']) {
  const n = Number(values.battles)
  const reports = [aiAccuracy(content, createRng(seed), 'war', n), aiAccuracy(content, createRng(seed + 1), 'league', n)]
  if (values.json) console.log(JSON.stringify({ seed, reports }))
  else {
    const pct = (x: number) => `${(x * 100).toFixed(1)}%`
    console.log(`AI prediction accuracy · seed ${seed} · ${n} random battles per kind (defender levels shifted −12…+12)`)
    console.table(Object.fromEntries(reports.map(r => [r.kind, { accuracy: pct(r.accuracy), brier: r.brier.toFixed(3), 'accuracy+mock': pct(r.accuracyWithMock), 'brier+mock': r.brierWithMock.toFixed(3) }])))
    for (const r of reports) console.log(`${r.kind} calibration: ${r.bins.map(b => `p ${b.range}: ${b.n} → ${pct(b.actual)}`).join(' · ')}`)
  }
  process.exit(0)
}

const TOP = 6 // "주력": the six highest-level pokemon
const mockBattles = Number(values['mock-battles'])
const ahead = /^ahead:(\d+)$/.exec(values['mock-enemy'] ?? '')
if (values['mock-enemy'] !== 'reference' && !ahead) throw new Error('--mock-enemy must be reference or ahead:N')
const mockEnemyLevel = (turn: number, team: number) => (ahead ? Math.min(referenceLevel(turn), team + Number(ahead[1])) : referenceLevel(turn))
/** SPEC-battle §10 reference opponent level by month (1-based): 1→10, 3→22, 5→36, 12→46, 24→56, 36→64. */
const REFERENCE: [number, number][] = [[1, 10], [3, 22], [5, 36], [12, 46], [24, 56], [36, 64]]
function referenceLevel(turn: number): number {
  const m = turn + 1
  for (let i = 0; i < REFERENCE.length - 1; i++) {
    const [a, x] = REFERENCE[i]!
    const [b, y] = REFERENCE[i + 1]!
    if (m >= a && m <= b) return Math.round(x + ((y - x) * (m - a)) / (b - a))
  }
  return REFERENCE.at(-1)![1]
}
const topAverage = (state: GameState, factionId: string) => {
  const levels = state.factions.find(f => f.id === factionId)!.pokemon.map(p => p.level).sort((a, b) => b - a).slice(0, TOP)
  return levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : 0
}

function invariantViolations(state: GameState, pack: ContentPack): string[] {
  const out: string[] = []
  for (const f of state.factions) {
    for (const [k, v] of Object.entries(f.resources)) if (v < 0) out.push(`turn ${state.turn} ${f.id}: ${k} = ${v}`)
    if (rosterCount(f, pack) > rosterCap(f, pack.balance)) out.push(`turn ${state.turn} ${f.id}: roster ${rosterCount(f, pack)} > cap`)
  }
  // Everything a loaded save must satisfy (squads, ids, HP, nodes…) must hold during play too.
  // (The sim hands the player slot to the AI, so the one-player-faction rule does not apply.)
  for (const issue of saveIssues(state, pack)) if (!issue.includes('player faction')) out.push(`turn ${state.turn}: ${issue}`)
  return out
}

interface Run { state: GameState; perTurn: number[]; aiTurn: number[]; trace: TraceEntry[]; levels: Record<string, number[]>; maxLevel: Record<string, number[]>; violations: string[]; slots: Record<string, number> }

function run(pack: ContentPack, seed = seedArg): Run {
  // The sim needs a nominal player slot; every faction is then handed to the AI. The slot's
  // trainer rotates with the seed so multi-seed runs cover every trainer.
  const region = pack.regions[0]!
  const options = pack.trainers.filter(t => t.region === region.id)
  const trainer = options[seed % options.length]!
  const created = newGame({ seed, playerRegion: region.id, playerTrainer: trainer.id, gender: 'male', length, starterChoice: trainer.starters.choice[0] }, pack)
  // --badges N: a head start of N badges counts the first N gyms (by unlock order) as beaten.
  const headStart = (id: string) => [...(pack.leagues[id]?.gyms ?? [])].sort((a, b) => a.unlockBadges - b.unlockBadges).slice(0, badges).map(g => g.id)
  let state: GameState = {
    ...created,
    factions: created.factions.map(f => ({ ...f, controller: 'ai' as const, badges, league: { ...f.league, gymsBeaten: headStart(f.id) } })),
  }
  const perTurn: number[] = []
  const aiTurn: number[] = []
  const trace: TraceEntry[] = []
  const levels: Record<string, number[]> = {}
  const maxLevel: Record<string, number[]> = {}
  const violations: string[] = []
  const slots: Record<string, number> = {} // encounter slots offered in year 1 (balls needed to try them all)
  for (let i = 0; i < turns && state.status === 'playing'; i++) {
    if (state.turn < 12) for (const f of state.factions) slots[f.id] = (slots[f.id] ?? 0) + monthlyEncounterSlots(state, f.id, pack)
    const t0 = performance.now()
    const planned = playAiTurn(state, pack, { mockBattles, mockEnemyLevel, trace })
    aiTurn.push(performance.now() - t0)
    state = advanceMonth(planned, pack)
    perTurn.push(performance.now() - t0)
    violations.push(...invariantViolations(state, pack))
    for (const f of state.factions) {
      ;(levels[f.id] ??= []).push(Math.round(topAverage(state, f.id) * 10) / 10)
      ;(maxLevel[f.id] ??= []).push(Math.max(0, ...f.pokemon.map(p => p.level)))
    }
  }
  return { state, perTurn, aiTurn, trace, levels, maxLevel, violations, slots }
}

function monthOf(state: GameState, type: 'elite-four-cleared' | 'became-champion', faction: string): number | null {
  const e = state.log.find(x => x.type === type && x.faction === faction)
  return e ? e.turn + 1 : null
}

/** Pokeballs gained (income) vs spent (capture attempts) per faction, overall and in year 1. */
function ballSupply(state: GameState) {
  const out: Record<string, { gained: number; used: number; gainedY1: number; usedY1: number }> = {}
  for (const f of state.factions) out[f.id] = { gained: 0, used: 0, gainedY1: 0, usedY1: 0 }
  for (const e of state.log) {
    const y1 = e.turn < 12
    if (e.type === 'income') {
      const g = e.gained.pokeballs ?? 0
      out[e.faction]!.gained += g
      if (y1) out[e.faction]!.gainedY1 += g
    }
    if (e.type === 'capture-succeeded' || e.type === 'capture-failed') {
      out[e.faction]!.used++
      if (y1) out[e.faction]!.usedY1++
    }
  }
  return out
}

const hash = (s: GameState) => createHash('sha256').update(serialize(s)).digest('hex').slice(0, 16)
const round = (x: number) => Math.round(x * 100) / 100

if (values.seeds) {
  // AI report over many games (plan-phase6 검증 기준, A7d): seeds seed … seed + N − 1.
  const games: GameMetrics[] = []
  const curve: Record<number, number[]> = {}
  for (let k = 0; k < Number(values.seeds); k++) {
    const r = run(content, seed + k)
    games.push(gameMetrics(seed + k, r.state, r.trace, Math.max(0, ...r.aiTurn), content))
    for (const lv of Object.values(r.levels)) for (const m of [12, 17, 24, 36]) if (lv[m - 1] !== undefined) (curve[m] ??= []).push(lv[m - 1]!)
    if (r.violations.length) console.log(`seed ${seed + k}: ${r.violations.length} invariant violations`)
  }
  if (values.json) console.log(JSON.stringify(games))
  // D1: AI main-team (top six) average level by month, over every faction and game (player reference: Lv56 at month 17).
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : '-')
  console.log(`AI top-6 level (aiExp.normal ${content.balance.difficulty.aiExp.normal}): ${Object.entries(curve).map(([m, xs]) => `m${m} ${avg(xs)}`).join(' · ')}`)
  const { failures } = printReport(games)
  process.exitCode = failures.length ? 1 : 0
  process.exit()
}

const t0 = performance.now()
const result = run(content)
const total = performance.now() - t0
const { state } = result
const stateHash = hash(state)
const deterministic = values['check-determinism'] ? hash(run(content).state) === stateHash : null

const summary = {
  seed,
  turns: state.turn,
  status: state.status,
  badges,
  mockBattles,
  mockEnemy: values['mock-enemy'],
  factions: state.factions.map(f => ({
    id: f.id,
    trainer: f.trainerId,
    nodes: state.nodes.filter(n => n.owner === f.id).length,
    pokemon: f.pokemon.length,
    top6Avg: round(topAverage(state, f.id)),
    badges: f.badges,
    e4: f.league.eliteFourCleared ? 'cleared' : `${f.league.eliteFourBeaten.length}/4`,
    champion: f.league.champion,
    buildings: Object.entries(f.buildings).map(([k, v]) => `${k}:${v}`).join(' '),
    ...f.resources,
  })),
  invariantViolations: result.violations.length,
  league: Object.fromEntries(state.factions.map(f => [f.id, {
    badgeMonths: state.log.filter(e => e.type === 'gym-cleared' && e.faction === f.id).map(e => e.turn + 1),
    gymFails: state.log.filter(e => e.type === 'league-challenge-failed' && e.faction === f.id && e.stage.startsWith('gym')).length,
    leagueTries: state.log.filter(e => (e.type === 'league-challenge-failed' && e.faction === f.id && e.stage.startsWith('league')) || (e.type === 'became-champion' && e.faction === f.id)).length,
    eliteFourClearedMonth: monthOf(state, 'elite-four-cleared', f.id),
    championMonth: monthOf(state, 'became-champion', f.id),
  }])),
  conquest: Object.fromEntries(state.factions.map(f => {
    const inv = state.log.filter(e => e.type === 'invasion' && e.faction === f.id)
    return [f.id, {
      invasions: inv.length,
      won: inv.filter(e => e.type === 'invasion' && e.won).length,
      vsGarrison: inv.filter(e => e.type === 'invasion' && e.garrison).length,
      firstInvasionMonth: inv[0] ? inv[0].turn + 1 : null,
      lost: state.log.filter(e => e.type === 'node-captured' && e.from === f.id).length,
      capitalLost: state.log.filter(e => e.type === 'capital-lost' && e.faction === f.id).length,
      rebellions: state.log.filter(e => e.type === 'rebellion-started' && e.faction === f.id && !e.defected).length,
      defections: state.log.filter(e => e.type === 'rebellion-started' && e.faction === f.id && e.defected).length,
      firstRebellionMonth: (() => { const e = state.log.find(x => x.type === 'rebellion-started' && x.faction === f.id); return e ? e.turn + 1 : null })(),
      suppressed: state.log.filter(e => e.type === 'rebellion-suppressed' && e.faction === f.id).length,
      stability: Object.entries(f.stability).map(([r, v]) => `${r}:${v}`).join(' '),
      occupiedNodes: state.nodes.filter(n => n.owner === f.id && n.regionId !== f.id).length,
      quest: f.quest ? `${f.quest.id} ${f.quest.done ? 'done' : `step ${f.quest.step}`}` : '-',
      defeated: f.defeated,
    }]
  })),
  result: state.result,
  tension: state.tension.value,
  uprisings: state.log.filter(e => e.type === 'uprising-started').map(e => (e.type === 'uprising-started' ? { month: e.turn + 1, kind: e.kind, legend: e.legend, nodes: e.nodes.length } : null)),
  uprisingsEnded: state.log.filter(e => e.type === 'uprising-ended').map(e => e.turn + 1),
  legends: state.legends,
  rebellions: state.rebellions.length,
  unownedNodes: state.nodes.filter(n => n.owner === null).length,
  ballSupply: Object.fromEntries(Object.entries(ballSupply(state)).map(([id, b]) => [id, { ...b, slotsY1: result.slots[id] ?? 0 }])),
  stateHash,
  ms: { contentLoad: round(loadMs), total: round(total), perTurnMax: round(Math.max(0, ...result.perTurn)), aiPerTurnMax: round(Math.max(0, ...result.aiTurn)) },
  aiActions: domainShares(result.trace),
  deterministic,
  ...(values.report === 'levels' ? { levels: { top6Avg: result.levels, max: result.maxLevel } } : {}),
}

if (values.json) {
  console.log(JSON.stringify(summary))
} else {
  console.log(`seed ${seed} · turns ${summary.turns} · status ${summary.status} · badges ${badges}`)
  console.table(summary.factions)
  if (values.report === 'levels') {
    console.log(`\nLevel report — average level of the top ${TOP} (max level in brackets), by month:`)
    const rows = Array.from({ length: state.turn }, (_, i) => ({
      month: i + 1,
      ...Object.fromEntries(Object.keys(result.levels).map(id => [id, `${result.levels[id]![i]} (${result.maxLevel[id]![i]})`])),
    }))
    console.table(rows)
  }
  console.log('\nLeague progress (month of each badge, failed gym tries, elite four / champion month):')
  console.table(Object.fromEntries(Object.entries(summary.league).map(([id, l]) => [id, {
    badges: l.badgeMonths.join(' '), gymFails: l.gymFails, leagueTries: l.leagueTries, e4: l.eliteFourClearedMonth ?? '-', champion: l.championMonth ?? '-',
  }])))
  console.log('\nConquest (invasions tried / won / vs garrison, first invasion month, nodes lost, capital lost, defeated):')
  console.table(summary.conquest)
  console.log(`tension ${state.tension.value} · uprisings ${JSON.stringify(summary.uprisings)} · ended ${JSON.stringify(summary.uprisingsEnded)} · legends ${JSON.stringify(state.legends)}`)
  console.log(`result: ${state.result ? `${state.result.reason} · winner ${state.result.winner ?? '-'} · scores ${JSON.stringify(state.result.scores)}` : '-'}`)
  console.log('\nPokeball supply (gained by income / spent on capture attempts):')
  console.table(Object.fromEntries(Object.entries(summary.ballSupply).map(([id, b]) => [id, {
    'year1 income / encounter slots': `${b.gainedY1} / ${b.slotsY1} = ${b.slotsY1 ? (b.gainedY1 / b.slotsY1).toFixed(2) : '-'}x`,
    'year1 income / attempts': `${b.gainedY1} / ${b.usedY1} = ${b.usedY1 ? (b.gainedY1 / b.usedY1).toFixed(2) : '-'}x`,
    total: `${b.gained} / ${b.used} = ${b.used ? (b.gained / b.used).toFixed(2) : '-'}x`,
  }])))
  console.log(`invariant violations: ${result.violations.length}${result.violations.length ? `\n  ${result.violations.slice(0, 5).join('\n  ')}` : ''}`)
  console.log(`state hash ${stateHash}${deterministic === null ? '' : ` · deterministic: ${deterministic}`}`)
  console.log(`time: content load ${summary.ms.contentLoad}ms, sim ${summary.ms.total}ms, slowest turn ${summary.ms.perTurnMax}ms (AI ${summary.ms.aiPerTurnMax}ms)`)
  console.log(`AI actions by domain: ${Object.entries(summary.aiActions).map(([f, d]) => `${f} ${Object.entries(d).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(' ')}`).join(' · ')}`)
}
if (deterministic === false || result.violations.length > 0) process.exitCode = 1
