/**
 * Phase 6 AI report over finished sim games (plan-phase6 "검증 기준", A7d):
 * per trainer — action share per domain, longest losing streak per battle class, how often a
 * streak of three or more happened, building investment shares; per game — invasions, first
 * invasion month, quests completed, garrison ratio, rebels / uprisings started vs put down,
 * winner. Failure flags (A7d): a domain above 60% of a trainer's decisions (the planner's unit;
 * the command distribution is reported beside it, CR2), or 3+ losing streaks
 * in more than a fifth of that trainer's games.
 */
import type { ContentPack } from '../../src/content/load.ts'
import type { GameState } from '../../src/core/types.ts'
import { outcomes, type BattleClass } from '../../src/ai/memory.ts'
import { DOMAINS, type TraceEntry } from '../../src/ai/plan.ts'

const CLASSES: BattleClass[] = ['gym', 'league', 'boss', 'war']

export interface FactionMetrics {
  faction: string
  trainer: string
  actions: number
  /** Share of planned decisions per domain (the planner's unit). */
  domains: Record<string, number>
  /** Share of the Commands those decisions issued per domain (CR2). */
  commandDomains: Record<string, number>
  longestStreak: Record<BattleClass, number>
  /** Separate runs of 3+ losses in a row (any class; league counted per battle). */
  streaks3: number
  buildings: Record<string, number>
  invasions: number
  firstInvasionMonth: number | null
  /** First invasion of another faction's node (not rebels, uprisings or hideouts). */
  firstWarMonth: number | null
  questDone: boolean
  eliteFourMonth: number | null
  occupied: number
  garrisoned: number
  rebellions: number
  suppressedOwnRebels: number
}

export interface GameMetrics {
  seed: number
  months: number
  winner: string | null
  factions: FactionMetrics[]
  /** Uprising forces raised (nodes) and put down. */
  uprisings: number
  uprisingsEnded: number
  /** Months with an uprising force standing, and those of them without any invasion (playtest-2 U stall). */
  uprisingMonths: number
  uprisingStallMonths: number
  /** playtest-6 D7: uprising waves, months from "all put down" to the next wave, months under a truce. */
  cycle: { starts: number; gaps: number[]; truceMonths: number }
  /** D2: nodes a faction lost to another faction, retake attempts and retakes within 3 months; capitals lost / recovered / fallen. */
  defense: { lost: number; tried: number; retaken: number; capitalsLost: number; capitalsRecovered: number; capitalsFallen: number; capitalMonths: number[] }
  aiMsMax: number
}

/** D2 defence metrics from the log. */
export function defenseStats(state: GameState): GameMetrics['defense'] {
  const out = { lost: 0, tried: 0, retaken: 0, capitalsLost: 0, capitalsRecovered: 0, capitalsFallen: 0, capitalMonths: [] as number[] }
  const log = state.log
  log.forEach((e, i) => {
    // Codex #6-4: only what happens after the loss in the log (same-month battles are ordered there).
    const after = (x: (typeof log)[number], j: number) => j > i && x.turn <= e.turn + 3
    if (e.type === 'node-captured' && e.from && e.from !== e.faction) {
      out.lost++
      if (log.some((x, j) => after(x, j) && x.type === 'invasion' && x.faction === e.from && x.nodeId === e.nodeId)) out.tried++
      if (log.some((x, j) => after(x, j) && x.type === 'node-captured' && x.faction === e.from && x.nodeId === e.nodeId)) out.retaken++
    }
    if (e.type === 'capital-lost') {
      out.capitalsLost++
      // The capital's fate: recovered, or the faction fell; months from the loss to that event.
      const end = log.findIndex((x, j) => j > i && (x.type === 'capital-recovered' || x.type === 'faction-defeated') && x.faction === e.faction)
      if (end >= 0) {
        const x = log[end]!
        if (x.type === 'capital-recovered') out.capitalsRecovered++
        else out.capitalsFallen++
        out.capitalMonths.push(x.turn - e.turn)
      }
    }
  })
  return out
}

/** playtest-6 D7: waves started, the gap from each uprising-ended to the next start, and months under a truce. */
export function uprisingCycle(state: GameState, truce: number): { starts: number; gaps: number[]; truceMonths: number } {
  const starts = state.log.filter(e => e.type === 'uprising-started').map(e => e.turn)
  const gaps: number[] = []
  for (const e of state.log) {
    if (e.type !== 'uprising-ended') continue
    const next = starts.find(t => t > e.turn)
    if (next !== undefined) gaps.push(next - e.turn)
  }
  const truceSet = new Set<number>()
  for (const t of starts) for (let m = t + 1; m <= t + truce && m < state.turn; m++) truceSet.add(m)
  return { starts: starts.length, gaps, truceMonths: truceSet.size }
}

/** Months an uprising force stood (raised at an earlier month end, not yet put down) and how many had no invasion. */
export function uprisingStall(state: GameState): { months: number; stall: number } {
  const standing = new Set<string>()
  let months = 0
  let stall = 0
  for (let m = 0; m < state.turn; m++) {
    for (const e of state.log) {
      if (e.turn === m - 1 && e.type === 'uprising-started') for (const n of e.nodes) standing.add(n)
    }
    const up = standing.size > 0
    for (const e of state.log) if (e.turn === m && e.type === 'rebellion-suppressed' && e.group === 'wild') standing.delete(e.nodeId)
    if (!up) continue
    months++
    if (!state.log.some(e => e.turn === m && e.type === 'invasion')) stall++
  }
  return { months, stall }
}

export function gameMetrics(seed: number, state: GameState, trace: readonly TraceEntry[], aiMsMax: number, content: ContentPack): GameMetrics {
  const factions = state.factions.map((f): FactionMetrics => {
    const mine = trace.filter(t => t.faction === f.id)
    const outs = outcomes(state, f.id)
    const longest = Object.fromEntries(CLASSES.map(c => {
      let run = 0
      let best = 0
      for (const o of outs.filter(x => x.cls === c)) {
        run = o.won ? 0 : run + 1
        best = Math.max(best, run)
      }
      return [c, best]
    })) as Record<BattleClass, number>
    let streaks3 = 0
    for (const c of CLASSES) {
      let run = 0
      for (const o of outs.filter(x => x.cls === c)) {
        run = o.won ? 0 : run + 1
        if (run === 3) streaks3++
      }
    }
    const builds = state.log.filter(e => e.type === 'building-upgraded' && e.faction === f.id)
    const buildings: Record<string, number> = {}
    for (const e of builds) if (e.type === 'building-upgraded') buildings[e.building] = (buildings[e.building] ?? 0) + 1
    const inv = state.log.filter(e => e.type === 'invasion' && e.faction === f.id)
    const occupiedNodes = state.nodes.filter(n => n.owner === f.id && n.regionId !== f.id)
    const guarded = new Set(f.squads.filter(q => !q.voyage).map(q => q.nodeId))
    return {
      faction: f.id,
      trainer: f.trainerId,
      actions: mine.length,
      domains: Object.fromEntries(DOMAINS.map(d => [d, mine.length ? mine.filter(t => t.domain === d).length / mine.length : 0])),
      commandDomains: (() => {
        const total = mine.reduce((a, t) => a + t.commands, 0)
        return Object.fromEntries(DOMAINS.map(d => [d, total ? mine.filter(t => t.domain === d).reduce((a, t) => a + t.commands, 0) / total : 0]))
      })(),
      longestStreak: longest,
      streaks3,
      buildings: Object.fromEntries(Object.entries(buildings).map(([k, v]) => [k, v / Math.max(1, builds.length)])),
      invasions: inv.length,
      firstInvasionMonth: inv[0] ? inv[0].turn + 1 : null,
      firstWarMonth: (() => { const w = inv.find(e => e.type === 'invasion' && e.defender !== null && e.defender !== f.id); return w ? w.turn + 1 : null })(),
      questDone: state.log.some(e => e.type === 'quest-completed' && e.faction === f.id),
      eliteFourMonth: (() => { const e = state.log.find(x => x.type === 'elite-four-cleared' && x.faction === f.id); return e ? e.turn + 1 : null })(),
      occupied: occupiedNodes.length,
      garrisoned: occupiedNodes.filter(n => guarded.has(n.id)).length,
      rebellions: state.log.filter(e => e.type === 'rebellion-started' && e.faction === f.id).length,
      suppressedOwnRebels: state.log.filter(e => e.type === 'rebellion-suppressed' && e.faction === f.id && e.against === f.id).length,
    }
  })
  const end = state.log.find(e => e.type === 'game-ended')
  return {
    seed,
    months: state.turn,
    winner: end && end.type === 'game-ended' ? end.winner ?? null : null,
    factions,
    uprisings: state.log.reduce((a, e) => a + (e.type === 'uprising-started' ? e.nodes.length : 0), 0),
    uprisingsEnded: state.log.filter(e => e.type === 'rebellion-suppressed' && e.group === 'wild').length,
    uprisingMonths: uprisingStall(state).months,
    uprisingStallMonths: uprisingStall(state).stall,
    cycle: uprisingCycle(state, content.balance.uprising.truceMonths),
    defense: defenseStats(state),
    aiMsMax: aiMsMax,
  }
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export function printReport(games: GameMetrics[]): { failures: string[] } {
  const all = games.flatMap(g => g.factions)
  const trainers = [...new Set(all.map(f => f.trainer))].sort()
  const failures: string[] = []
  console.log(`\nAI report · ${games.length} games · months ${games.map(g => g.months).join(',')}`)
  console.log('A7d share by domain as decisions / commands (CR2: the decision is the budget and A7d unit; command shares are shown for reference — one capture and one invasion are each one command), losing streaks, building investment (per trainer):')
  const rows: Record<string, Record<string, string>> = {}
  for (const t of trainers) {
    const fs = all.filter(f => f.trainer === t)
    const share = Object.fromEntries(DOMAINS.map(d => [d, avg(fs.map(f => f.domains[d]!))]))
    const cmdShare = Object.fromEntries(DOMAINS.map(d => [d, avg(fs.map(f => f.commandDomains[d]!))]))
    const streakGames = fs.filter(f => f.streaks3 > 0).length
    const topBuilding = Object.entries(fs.reduce<Record<string, number>>((acc, f) => { for (const [k, v] of Object.entries(f.buildings)) acc[k] = (acc[k] ?? 0) + v / fs.length; return acc }, {})).sort((a, b) => b[1] - a[1])[0]
    rows[t] = {
      games: String(fs.length),
      ...Object.fromEntries(DOMAINS.map(d => [d, `${pct(share[d]!)} / ${pct(cmdShare[d]!)}`])),
      'max streak g/l/b/w': CLASSES.map(c => Math.max(0, ...fs.map(f => f.longestStreak[c]))).join('/'),
      '3+ streak games': `${streakGames}/${fs.length}`,
      'top building': topBuilding ? `${topBuilding[0]} ${pct(topBuilding[1])}` : '-',
    }
    for (const d of DOMAINS) {
      if (share[d]! > 0.6) failures.push(`${t}: ${d} ${pct(share[d]!)} of decisions (> 60%)`)
    }
    if (streakGames / fs.length > 0.2) failures.push(`${t}: 3+ losing streaks in ${streakGames}/${fs.length} games`)
  }
  console.table(rows)
  const firsts = all.map(f => f.firstInvasionMonth).filter((x): x is number => x !== null)
  const gamesWithInvasion = games.filter(g => g.factions.some(f => f.invasions > 0)).length
  const occupied = all.reduce((a, f) => a + f.occupied, 0)
  console.log(`invasions: ${gamesWithInvasion}/${games.length} games have one · total ${all.reduce((a, f) => a + f.invasions, 0)} · first invasion month per faction (when any): min ${Math.min(...firsts)} median ${firsts.sort((a, b) => a - b)[Math.floor(firsts.length / 2)] ?? '-'} max ${Math.max(...firsts)} · factions that never invaded ${all.length - firsts.length}/${all.length}`)
  const wars = all.map(f => f.firstWarMonth).filter((x): x is number => x !== null).sort((a, b) => a - b)
  console.log(`wars (invading another faction): ${games.filter(g => g.factions.some(f => f.firstWarMonth !== null)).length}/${games.length} games · first per faction: ${wars.length ? `min ${wars[0]} median ${wars[Math.floor(wars.length / 2)]} max ${wars.at(-1)}` : '-'} · ${wars.length}/${all.length} factions`)
  console.log(`elite four cleared: ${all.filter(f => f.eliteFourMonth !== null).length}/${all.length} factions · months ${all.map(f => f.eliteFourMonth).filter(x => x !== null).sort((a, b) => a! - b!).join(',')}`)
  console.log(`quests completed: ${all.filter(f => f.questDone).length} (${(all.filter(f => f.questDone).length / games.length).toFixed(2)} per game) · by trainer ${trainers.map(t => `${t} ${all.filter(f => f.trainer === t && f.questDone).length}/${all.filter(f => f.trainer === t).length}`).join(' ')}`)
  console.log(`garrison: ${all.reduce((a, f) => a + f.garrisoned, 0)}/${occupied} occupied nodes guarded at the end · rebels started ${all.reduce((a, f) => a + f.rebellions, 0)}, own rebels put down ${all.reduce((a, f) => a + f.suppressedOwnRebels, 0)}`)
  console.log(`uprising forces: ${games.reduce((a, g) => a + g.uprisings, 0)} nodes seized, ${games.reduce((a, g) => a + g.uprisingsEnded, 0)} put down`)
  const D = games.reduce((a, g) => ({ lost: a.lost + g.defense.lost, tried: a.tried + g.defense.tried, retaken: a.retaken + g.defense.retaken, capitalsLost: a.capitalsLost + g.defense.capitalsLost, capitalsRecovered: a.capitalsRecovered + g.defense.capitalsRecovered, capitalsFallen: a.capitalsFallen + g.defense.capitalsFallen, capitalMonths: [...a.capitalMonths, ...g.defense.capitalMonths] }), { lost: 0, tried: 0, retaken: 0, capitalsLost: 0, capitalsRecovered: 0, capitalsFallen: 0, capitalMonths: [] as number[] })
  const months = Object.entries(D.capitalMonths.reduce<Record<number, number>>((a, m) => ({ ...a, [m]: (a[m] ?? 0) + 1 }), {})).map(([m, n]) => `${m}개월 ${n}`).join(', ')
  console.log(`defence (playtest-3 D2): nodes lost to factions ${D.lost} · retake tried within 3 months ${D.tried} (${D.lost ? Math.round((D.tried / D.lost) * 100) : 0}%) · retaken ${D.retaken} (${D.lost ? Math.round((D.retaken / D.lost) * 100) : 0}%) · capitals lost ${D.capitalsLost}, recovered ${D.capitalsRecovered}, fallen ${D.capitalsFallen} · months from loss to recovery / fall: ${months || '-'}`)
  console.log(`uprising stall (playtest-2 U): months with a force standing ${games.reduce((a, g) => a + g.uprisingMonths, 0)} · of them without any invasion ${games.reduce((a, g) => a + g.uprisingStallMonths, 0)} · worst game ${Math.max(0, ...games.map(g => g.uprisingStallMonths))}`)
  const gaps = games.flatMap(g => g.cycle.gaps).sort((a, b) => a - b)
  console.log(`uprising cycle (playtest-6 D7): waves ${games.reduce((a, g) => a + g.cycle.starts, 0)} (${games.map(g => g.cycle.starts).join(',')}) · months from all put down to the next wave: ${gaps.length ? `min ${gaps[0]} median ${gaps[Math.floor(gaps.length / 2)]} max ${gaps.at(-1)} (n=${gaps.length})` : '-'} · truce months ${games.reduce((a, g) => a + g.cycle.truceMonths, 0)} (avg ${avg(games.map(g => g.cycle.truceMonths)).toFixed(1)}/game)`)
  const winners: Record<string, number> = {}
  for (const g of games) winners[g.winner ?? 'none'] = (winners[g.winner ?? 'none'] ?? 0) + 1
  console.log(`winners: ${Object.entries(winners).map(([k, v]) => `${k} ${v}`).join(' · ')} · AI turn max ${Math.max(...games.map(g => g.aiMsMax)).toFixed(0)}ms`)
  console.log(failures.length ? `A7d FAIL:\n  ${failures.join('\n  ')}` : 'A7d: pass')
  if (gamesWithInvasion < games.length) failures.push(`invasions missing in ${games.length - gamesWithInvasion} games`)
  return { failures }
}
