/**
 * Pre-battle screen (SPEC-battle §전투 전, docs/design/08-playtest-2.md F): the opponent (trainer
 * picture and team), a sprite grid to pick fighters (sortable), the formation with the live member
 * list beside it (roles set there), the tactic. The first formation is recommended against the
 * opponent's types and levels (pickTeam / ordersFor, the AI's own team choice).
 */
import { useMemo, useState, type ReactNode } from 'react'
import { ordersFor, pickTeam } from '../../ai/team.ts'
import type { ContentPack } from '../../content/load.ts'
import type { BattleKind, BattleRole, BattleTactic, DeployOrder, GameState, GridCell } from '../../core/types.ts'
import { defaultRole as roleFor, recommendFormation } from '../../systems/battle/deploy.ts'
import { counterRoles, planFormation } from '../../systems/battle/formation.ts'
import { canBattle } from '../../systems/roster/recovery.ts'
import { Reason } from '../components/Reason.tsx'
import { TrainerPortrait } from '../components/TrainerPortrait.tsx'
import { TypeMarks } from '../components/TypeMark.tsx'
import type { Opponent } from '../battle-texts.ts'
import { Sprite } from '../map/Sprite.tsx'
import { reasonKo } from '../reasons.ts'
import { roleEffectLines, tacticHint } from '../battle-text.ts'
import { usePointerDrag } from '../panels/pointer-drag.ts'
import { maxHp } from '../../systems/roster/stats.ts'

/** Role buttons (playtest-3 9C): icon, name and what the role does. */
const ROLES: { value: BattleRole; label: string; icon: string; hint: string }[] = [
  { value: 'assault', label: '돌격', icon: '⚔️', hint: '앞으로 나가 가까운 적을 친다' },
  { value: 'hold', label: '유지', icon: '🛡️', hint: '자리를 지키며 다가온 적을 친다' },
  { value: 'rear', label: '후방', icon: '🏹', hint: '뒤에서 사거리로 친다' },
]
/** Hints come from balance (Codex #7-4). */
const TACTICS: { value: BattleTactic; label: string }[] = [
  { value: 'aggressive', label: '공격적' },
  { value: 'defensive', label: '방어적' },
  { value: 'type-advantage', label: '상성 우선' },
  { value: 'preserve', label: '체력 보존' },
]

interface Props {
  content: ContentPack
  game: GameState
  kind: BattleKind
  title: string
  description: string
  error?: string
  /** Only these pokemon may fight (an invading squad); default: every ready pokemon. */
  candidates?: readonly string[]
  /** Extra panel next to the formation (scouting report). */
  aside?: ReactNode
  /** The other side as far as it is known (F4); null for mock battles. */
  opponent?: Opponent | null
  onStart: (units: DeployOrder[], tactic: BattleTactic) => void
  onCancel: () => void
}

/** Front column first, top to bottom (cells of the attacker deploy zone). */
function deployCells(columns: number, rows: number): GridCell[] {
  const out: GridCell[] = []
  for (let x = columns - 1; x >= 0; x--) for (let y = 0; y < rows; y++) out.push({ x, y })
  return out
}
const key = (c: GridCell) => `${c.x},${c.y}`

const SORTS = { level: '레벨순', dex: '도감번호순', name: '이름순' } as const
type SortKey = keyof typeof SORTS

export function PreBattle({ content, game, kind, title, description, error, candidates, aside, opponent = null, onStart, onCancel }: Props) {
  const grid = content.balance.battle.grids[kind]!
  const player = game.factions.find(f => f.controller === 'player')!
  const ready = player.pokemon.filter(p => canBattle(p, game.turn) && (!candidates || candidates.includes(p.id)))
  const defaultRole = (species: string): BattleRole => roleFor(species, content)
  const cells = useMemo(() => deployCells(grid.deployColumns, grid.height), [grid.deployColumns, grid.height])

  // F1: the first formation picks the best team against the opponent's types and levels, then
  // places it by the A4 formation rule (front sturdy melee, back ranged dealers).
  const enemy = opponent?.members.map(m => m.species) ?? []
  // X4: roles matched to the opponent's reach (melee-heavy: rear holds; ranged-heavy: hold assaults).
  const best = () => {
    const team = pickTeam(ready, grid.maxUnits, enemy, content).map(p => ({ pokemonId: p.id, species: p.species }))
    return enemy.length ? planFormation(team, 'attacker', kind, content, counterRoles(team, enemy, content)) : ordersFor(pickTeam(ready, grid.maxUnits, enemy, content), kind, content)
  }
  const [orders, setOrders] = useState<DeployOrder[]>(best)
  const [tactic, setTactic] = useState<BattleTactic>('aggressive')
  const [moving, setMoving] = useState<string | null>(null)
  const [sort, setSort] = useState<SortKey>('level')
  const pool = [...ready].sort((a, b) => {
    const sa = content.species[a.species]!
    const sb = content.species[b.species]!
    if (sort === 'dex') return sa.dex - sb.dex || b.level - a.level
    if (sort === 'name') return sa.name.ko.localeCompare(sb.name.ko, 'ko') || b.level - a.level
    return b.level - a.level || sa.dex - sb.dex
  })
  const setRole = (id: string, role: BattleRole) => setOrders(os => os.map(o => (o.pokemonId === id ? { ...o, role } : o)))

  const name = (id: string) => content.species[player.pokemon.find(p => p.id === id)!.species]!.name.ko
  const toggle = (id: string) => {
    // Codex #8-4: a pokemon taken off the team is no longer the one being moved.
    if (moving === id) setMoving(null)
    setOrders(os => {
      if (os.some(o => o.pokemonId === id)) return os.filter(o => o.pokemonId !== id)
      if (os.length >= grid.maxUnits) return os
      const free = cells.find(c => !os.some(o => key(o.cell) === key(c)))!
      return [...os, { pokemonId: id, role: defaultRole(player.pokemon.find(p => p.id === id)!.species), cell: free }]
    })
  }

  const placeAt = (id: string, c: GridCell) => {
    const mover = orders.find(o => o.pokemonId === id)
    if (!mover) return
    const here = orders.find(o => key(o.cell) === key(c))
    setOrders(os => os.map(o => {
      if (o.pokemonId === id) return { ...o, cell: c }
      if (here && o.pokemonId === here.pokemonId) return { ...o, cell: mover.cell } // swap
      return o
    }))
  }
  const recommend = () => setOrders(os => recommendFormation(
    os.map(o => ({ pokemonId: o.pokemonId, species: player.pokemon.find(p => p.id === o.pokemonId)!.species })), 'attacker', kind, content))
  // playtest-5 B4: pointer drag on the grid (HTML5 drag never started from these buttons); a tap still selects.
  const { drag, start } = usePointerDrag((id, t) => {
    const [x, y] = t.place.split(',').map(Number)
    placeAt(id, { x: x!, y: y! })
    setMoving(null)
  }, '')
  const sprite = (id: string) => content.species[player.pokemon.find(p => p.id === id)!.species]!.sprites.front
  const clickCell = (c: GridCell) => {
    const here = orders.find(o => key(o.cell) === key(c))
    if (!moving) {
      if (here) setMoving(here.pokemonId)
      return
    }
    const mover = orders.find(o => o.pokemonId === moving)
    if (!mover) { setMoving(here ? here.pokemonId : null); return }
    setOrders(os => os.map(o => {
      if (o.pokemonId === moving) return { ...o, cell: c }
      if (here && o.pokemonId === here.pokemonId) return { ...o, cell: mover.cell } // swap
      return o
    }))
    setMoving(null)
  }

  return (
    <section aria-labelledby="pre-title" className="pre-battle">
      <h2 id="pre-title">{title}</h2>
      <p>{description} 최대 {grid.maxUnits}마리, 같은 종 여러 마리 가능.</p>

      {opponent && (
        <section className="opponent" aria-label="상대">
          {opponent.trainer ? <TrainerPortrait name={opponent.trainer} /> : <span className="trainer-portrait emblem" role="img" aria-label="야생 세력">?</span>}
          <div>
            <strong>{opponent.trainer ?? '야생·반란 세력'}</strong>
            <ul className="sprite-row">
              {opponent.members.map((m, i) => (
                <li key={i}><Sprite species={m.species} content={content} size={48} side="enemy" /><small>Lv{m.level}</small></li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <fieldset className="choice">
        <legend>출전 포켓몬 ({orders.length}/{grid.maxUnits}) · 그림을 눌러 넣고 빼기</legend>
        <label className="sort">정렬
          <select value={sort} onChange={e => setSort(e.target.value as SortKey)}>
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {ready.length === 0 && <p>출전할 수 있는 포켓몬이 없습니다.</p>}
        <ul className="pick-grid">
          {pool.map(p => {
            const sp = content.species[p.species]!
            const on = orders.some(o => o.pokemonId === p.id)
            const hp = maxHp(sp, p.level, content.balance)
            return (
              <li key={p.id}>
                <button type="button" className={`pick${on ? ' on' : ''}`} aria-pressed={on} aria-label={`${sp.name.ko} Lv${p.level} 출전`}
                  disabled={!on && orders.length >= grid.maxUnits} onClick={() => toggle(p.id)}>
                  <Sprite species={p.species} content={content} size={44} />
                  <span className="pick-name">{sp.name.ko}</span>
                  <small>Lv{p.level}</small>
                  <span className="hp-bar" aria-hidden="true"><i style={{ width: `${Math.round((p.hp / hp) * 100)}%` }} /></span>
                  <TypeMarks types={sp.types} size={16} row />
                </button>
              </li>
            )
          })}
        </ul>
      </fieldset>

      <fieldset className="choice">
        <legend>진형 (끌어다 놓거나, 칸을 눌러 고른 뒤 옮길 칸을 누르세요 · 오른쪽이 최전열)</legend>
        <button type="button" className="small" onClick={() => { setMoving(null); setOrders(best()) }}>추천 배치{opponent ? ' (상대 상성·레벨)' : ''}</button>{' '}
        <button type="button" className="small" onClick={() => { setMoving(null); recommend() }}>역할대로 배치</button>
        {/* playtest-5 B2: what each role does, from balance. */}
        {/* playtest-6 D6: one role per line, "[icon] 돌격 : 받는 피해 −15%". */}
        <ul className="role-effects hint">{roleEffectLines(content).map(l => <li key={l.role}><span aria-hidden="true">{l.icon}</span> {l.text}</li>)}</ul>
        <div className="formation-wrap">
        {/* Plain buttons (review I6): a real ARIA grid would need roving focus and arrow keys. */}
        <div className="formation" style={{ gridTemplateColumns: `repeat(${grid.deployColumns}, 1fr)` }} role="group" aria-label="진형 칸">
          {Array.from({ length: grid.height }, (_, y) =>
            Array.from({ length: grid.deployColumns }, (_, x) => {
              const o = orders.find(v => v.cell.x === x && v.cell.y === y)
              const selected = !!o && o.pokemonId === moving
              return (
                <button key={`${x},${y}`} type="button" className={`slot${selected ? ' moving' : ''}${drag?.over === `${x},${y}` ? ' over' : ''}${drag && drag.id === o?.pokemonId ? ' lifted' : ''}`} aria-pressed={selected} data-drop={`${x},${y}`}
                  aria-label={`${x + 1}열 ${y + 1}행${o ? `: ${name(o.pokemonId)}` : ': 빈 칸'}${selected ? ' (옮길 포켓몬)' : ''}`} onClick={() => clickCell({ x, y })}
                  {...(o ? { onPointerDown: start(o.pokemonId) } : {})}>
                  {o && <img src={sprite(o.pokemonId)} alt="" width={32} height={32} draggable={false} />}
                  {o ? <span>{name(o.pokemonId)}</span> : ''}
                </button>
              )
            }))}
        </div>
          <ol className="member-list" aria-label="편성 멤버">
            {orders.map(o => {
              const p = player.pokemon.find(x => x.id === o.pokemonId)!
              const sp = content.species[p.species]!
              return (
                <li key={o.pokemonId} className="member-card">
                  <Sprite species={p.species} content={content} size={48} />
                  <div className="member-body">
                    <span className="member-name">{sp.name.ko} <small>Lv{p.level}</small></span>
                    <div className="role-buttons" role="group" aria-label={`${sp.name.ko} 역할`}>
                      {ROLES.map(r => (
                        <button key={r.value} type="button" className={`role-btn${o.role === r.value ? ' on' : ''}`} aria-pressed={o.role === r.value}
                          title={r.hint} onClick={() => setRole(o.pokemonId, r.value)}>
                          <span aria-hidden="true">{r.icon}</span> {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button type="button" className="small member-remove" aria-label={`${sp.name.ko} 빼기`} onClick={() => toggle(o.pokemonId)}>✕</button>
                </li>
              )
            })}
          </ol>
        </div>
        {drag && <img className="drag-ghost" src={sprite(drag.id)} alt="" width={48} height={48} style={{ left: drag.x, top: drag.y }} aria-hidden="true" />}
        <p className="hint" aria-live="polite">{moving ? `${name(moving)}을(를) 옮길 칸을 누르세요.` : ''}</p>
      </fieldset>

      {aside}

      <fieldset className="choice">
        <legend>작전</legend>
        {TACTICS.map(t => (
          <label key={t.value} className="choice-item">
            <input type="radio" name="tactic" checked={tactic === t.value} onChange={() => setTactic(t.value)} />
            <span>{t.label}</span> <small>{tacticHint(t.value, content)}</small>
          </label>
        ))}
      </fieldset>

      {error && <p role="alert" className="blocker">{reasonKo(error)}</p>}
      <button type="button" className="primary" disabled={orders.length === 0} aria-describedby={orders.length === 0 ? 'why-start' : undefined} onClick={() => onStart(orders, tactic)}>전투 시작</button>{' '}
      <Reason id="why-start" reason={orders.length === 0 ? 'choose at least one pokemon' : null} />{' '}
      <button type="button" onClick={onCancel}>취소</button>
    </section>
  )
}
