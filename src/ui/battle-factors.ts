/**
 * X2 (SPEC-delta-playtest3 D5): the three facts that decided a battle, from its log, for the result
 * screen. Candidates are scored by how lopsided they are and the top three are shown, e.g.
 * "후딘이 3마리 격파, 아군 피해의 38%", "잠만보가 받은 피해의 42%를 흡수", "상성 우위 공격이 피해의 35%".
 */
import type { ContentPack } from '../content/load.ts'
import type { BattleLog, Side } from '../systems/battle/types.ts'

interface Factor { score: number; text: string }

/**
 * Real HP each unit took away and lost (Codex #6-6): a hit counts only the HP it actually removed
 * (the target's HP before it minus `hpAfter`), never the overkill. Also the part of each side's
 * real damage that came from super-effective hits.
 */
export function realDamage(log: BattleLog) {
  const hp = new Map(log.units.map(u => [u.unit, u.hpStart]))
  const dealt = new Map<number, number>()
  const taken = new Map<number, number>()
  const strong = new Map<number, number>()
  // phase 12 L6: HP healed by each unit, and damage kept off each target by "damage taken" buffs.
  const healed = new Map<number, number>()
  const blocked = new Map<number, number>()
  // Codex #9-3: the active lowering states per unit and stat. A new state of the same kind and stat
  // replaces the old one (as in the engine), so a refreshed guard counts once. "taken" lowered on
  // the one hit and "dealt" lowered on the attacker both keep damage off the one hit.
  const lowered = new Map<string, { value: number; until: number }>()
  const key = (unit: number, kind: string, stat: 'dealt' | 'taken') => `${unit}:${kind}:${stat}`
  const active = (unit: number, stat: 'dealt' | 'taken', tick: number) => ['buff', 'debuff'].reduce((a, kind) => {
    const st = lowered.get(key(unit, kind, stat))
    return st && st.until > tick ? a + st.value : a
  }, 0)
  for (const e of log.events) {
    if (e.type === 'heal') {
      hp.set(e.target, e.hpAfter)
      healed.set(e.unit, (healed.get(e.unit) ?? 0) + e.amount)
      continue
    }
    if (e.type === 'status' && (e.kind === 'buff' || e.kind === 'debuff')) {
      lowered.set(key(e.target, e.kind, statOf(e)), { value: Math.min(0, e.value), until: e.untilTick })
      continue
    }
    if (e.type !== 'damage') continue
    const mult = (1 + active(e.unit, 'dealt', e.tick)) * (1 + active(e.target, 'taken', e.tick))
    if (mult < 1 && mult > 0) blocked.set(e.target, (blocked.get(e.target) ?? 0) + Math.round(e.amount * (1 / mult - 1)))
    const real = Math.max(0, (hp.get(e.target) ?? 0) - e.hpAfter)
    hp.set(e.target, e.hpAfter)
    dealt.set(e.unit, (dealt.get(e.unit) ?? 0) + real)
    taken.set(e.target, (taken.get(e.target) ?? 0) + real)
    if (e.effectiveness > 1) strong.set(e.unit, (strong.get(e.unit) ?? 0) + real)
  }
  return { dealt, taken, strong, healed, blocked }
}

/** Which stat a buff/debuff changes: the event says so; older logs → by kind and sign (a lowering buff guards, a lowering debuff weakens attacks). */
function statOf(e: { kind: string; value: number; stat?: 'dealt' | 'taken' }): 'dealt' | 'taken' {
  if (e.stat) return e.stat
  return (e.kind === 'buff') === (e.value < 0) ? 'taken' : 'dealt'
}

export function battleFactors(log: BattleLog, me: Side, content: ContentPack): string[] {
  const name = (u: number) => content.species[log.units[u]!.species]?.name.ko ?? log.units[u]!.species
  const mine = (u: number) => log.units[u]!.side === me
  const { dealt, taken, strong, healed, blocked } = realDamage(log)
  const kos = new Map<number, number>()
  for (const e of log.events) if (e.type === 'faint') kos.set(e.by, (kos.get(e.by) ?? 0) + 1)
  const sum = (m: Map<number, number>, side: boolean) => [...m.entries()].filter(([u]) => mine(u) === side).reduce((a, [, v]) => a + v, 0)
  const myDamage = sum(dealt, true)
  const foeDamage = sum(dealt, false)
  const myStrong = sum(strong, true)
  const foeStrong = sum(strong, false)
  const pct = (x: number) => Math.round(x * 100)
  const out: Factor[] = []
  const best = (side: boolean, m: Map<number, number>) => [...m.entries()].filter(([u]) => mine(u) === side).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]
  // Our and their best striker.
  const ace = best(true, dealt)
  if (ace && myDamage > 0) {
    const share = ace[1] / myDamage
    const k = kos.get(ace[0]) ?? 0
    out.push({ score: share + 0.15 * k, text: `${name(ace[0])}이(가) ${k ? `${k}마리 격파, ` : ''}아군 피해의 ${pct(share)}%를 냈다` })
  }
  const foe = best(false, dealt)
  if (foe && foeDamage > 0) {
    const share = foe[1] / foeDamage
    const k = kos.get(foe[0]) ?? 0
    out.push({ score: (share + 0.15 * k) * 0.9, text: `상대 ${name(foe[0])}이(가) ${k ? `${k}마리를 쓰러뜨리고 ` : ''}상대 피해의 ${pct(share)}%를 냈다` })
  }
  // Our wall: the unit that soaked up most of what we took.
  const wall = best(true, taken)
  if (wall && foeDamage > 0 && log.units.filter(u => u.side === me).length > 1) {
    const share = wall[1] / foeDamage
    out.push({ score: share, text: `${name(wall[0])}이(가) 받은 피해의 ${pct(share)}%를 막아 냈다${log.units[wall[0]]!.fainted ? '' : ' (끝까지 버팀)'}` })
  }
  // Type matchups.
  if (myDamage > 0 && myStrong / myDamage >= 0.2) out.push({ score: myStrong / myDamage, text: `상성 우위 공격이 아군 피해의 ${pct(myStrong / myDamage)}%` })
  if (foeDamage > 0 && foeStrong / foeDamage >= 0.2) out.push({ score: foeStrong / foeDamage, text: `상대의 상성 우위 공격이 받은 피해의 ${pct(foeStrong / foeDamage)}%` })
  // phase 12 L6: heals and damage kept off by guards (legend moves).
  const myHeal = sum(healed, true)
  if (myHeal > 0 && foeDamage > 0) {
    const top = best(true, healed)!
    const others = [...healed.entries()].filter(([u, v]) => mine(u) && u !== top[0] && v > 0).length
    out.push({ score: myHeal / foeDamage, text: others ? `${name(top[0])} 등 ${others + 1}마리가 아군 HP ${myHeal}을(를) 회복했다 (${name(top[0])} ${top[1]})` : `${name(top[0])}이(가) 아군 HP ${myHeal}을(를) 회복했다` })
  }
  const myBlocked = sum(blocked, true)
  if (myBlocked > 0 && foeDamage > 0) out.push({ score: myBlocked / (foeDamage + myBlocked), text: `방어 효과가 받은 피해 ${myBlocked}을(를) 막았다` })
  // Levels.
  const avg = (s: boolean) => { const us = log.units.filter(u => (u.side === me) === s); return us.reduce((a, u) => a + u.level, 0) / Math.max(1, us.length) }
  const gap = avg(true) - avg(false)
  if (Math.abs(gap) >= 3) out.push({ score: Math.min(1, Math.abs(gap) / 15), text: `평균 레벨 ${gap > 0 ? '+' : ''}${Math.round(gap)} ${gap > 0 ? '우세' : '열세'}` })
  // Withdrawals (HP-preserve tactic).
  const left = log.events.filter(e => e.type === 'withdraw' && mine(e.unit)).length
  if (left) out.push({ score: 0.25 * left, text: `아군 ${left}마리가 체력 보존으로 후퇴` })
  if (log.result.reason === 'time-limit') out.push({ score: 0.3, text: '시간 종료: 남은 체력 비율로 판정' })
  return out.sort((a, b) => b.score - a.score).slice(0, 3).map(f => f.text)
}

/** playtest-4 U5: our top three for real damage dealt and taken (species, HP). */
export interface DamageRank { name: string; hp: number; share: number }

/** Top three of my side by real HP dealt / taken, with each one's share of the side's total (playtest-5 B3). */
export function damageRanks(log: BattleLog, me: Side, content: ContentPack): { dealt: DamageRank[]; taken: DamageRank[] } {
  const { dealt, taken } = realDamage(log)
  const top = (m: Map<number, number>) => {
    const mine = [...m.entries()].filter(([u, v]) => log.units[u]!.side === me && v > 0)
    const total = mine.reduce((a, [, v]) => a + v, 0)
    return mine.sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3)
      .map(([u, hp]) => ({ name: content.species[log.units[u]!.species]?.name.ko ?? log.units[u]!.species, hp, share: hp / total }))
  }
  return { dealt: top(dealt), taken: top(taken) }
}
