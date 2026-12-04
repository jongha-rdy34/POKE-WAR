/**
 * X2 (SPEC-delta-playtest3 D5): the three facts that decided a battle, from its log, for the result
 * screen. Candidates are scored by how lopsided they are and the top three are shown, e.g.
 * "후딘이 3마리 격파, 아군 피해의 38%", "잠만보가 받은 피해의 42%를 흡수", "상성 우위 공격이 피해의 35%".
 */
import type { ContentPack } from '../content/load.ts'
import type { BattleLog, Side } from '../systems/battle/types.ts'

interface Factor { score: number; text: string }

export function battleFactors(log: BattleLog, me: Side, content: ContentPack): string[] {
  const name = (u: number) => content.species[log.units[u]!.species]?.name.ko ?? log.units[u]!.species
  const mine = (u: number) => log.units[u]!.side === me
  const dealt = new Map<number, number>()
  const taken = new Map<number, number>()
  const kos = new Map<number, number>()
  let myDamage = 0
  let foeDamage = 0
  let myStrong = 0
  let foeStrong = 0
  for (const e of log.events) {
    if (e.type === 'damage') {
      dealt.set(e.unit, (dealt.get(e.unit) ?? 0) + e.amount)
      taken.set(e.target, (taken.get(e.target) ?? 0) + e.amount)
      if (mine(e.unit)) { myDamage += e.amount; if (e.effectiveness > 1) myStrong += e.amount } else { foeDamage += e.amount; if (e.effectiveness > 1) foeStrong += e.amount }
    }
    if (e.type === 'faint') kos.set(e.by, (kos.get(e.by) ?? 0) + 1)
  }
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
