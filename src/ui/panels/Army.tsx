/**
 * Pokemon and squads on one screen (docs/design/08-playtest-2.md A, SPEC-delta-playtest2 T):
 * squads, the training slots and the bench on top as drop zones (drag a pokemon, or pick its place
 * from the card's list — the keyboard path), the roster below as cards (name, gender, level, HP /
 * each move with its type mark and power / evolution), sorted by level, dex number or name.
 * "추천 편성" fills a squad with recommendSquad; bulk release asks once for every checked pokemon.
 */
import { useMemo, useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import { battleMovesFor, moveView } from '../../content/moves.ts'
import type { Command, Faction, GameState, PokemonInstance } from '../../core/types.ts'
import { squadCap } from '../../systems/conquest/squads.ts'
import { commandBlocker, issueCommand } from '../../systems/index.ts'
import { rosterCap, rosterCount } from '../../systems/roster/pokemon.ts'
import { recommendSquad } from '../../systems/roster/recommend.ts'
import { canBattle } from '../../systems/roster/recovery.ts'
import { maxHp } from '../../systems/roster/stats.ts'
import { trainingSlots } from '../../systems/roster/training.ts'
import { stoneAlternativePrice } from '../../systems/economy/buildings.ts'
import { Gender } from '../components/Gender.tsx'
import { Reason } from '../components/Reason.tsx'
import { TypeMark } from '../components/TypeMark.tsx'
import { speciesInfo } from '../labels.ts'
import { reasonKo } from '../reasons.ts'
import { Sprite } from '../map/Sprite.tsx'
import { CandyPicker } from './CandyPicker.tsx'
import { usePointerDrag } from './pointer-drag.ts'

interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onCommand: (cmd: Command) => void
}

/** Where a pokemon is: a squad id, 'training', 'bench'; 'new' only as a destination (forms a squad). */
type Place = string
const SORTS = { level: '레벨순', dex: '도감번호순', name: '이름순' } as const
type SortKey = keyof typeof SORTS
const TRIGGER_KO = { stone: '돌', trade: '교류', other: '특수', level: '레벨' } as const

export function placeOf(f: Faction, id: string): Place {
  if (f.training.includes(id)) return 'training'
  return f.squads.find(q => q.pokemonIds.includes(id))?.id ?? 'bench'
}

/** Commands that move pokemon `id` to `dest` (empty when it is already there). */
export function moveCommands(f: Faction, id: string, dest: Place): Command[] {
  const from = placeOf(f, id)
  if (from === dest) return []
  const out: Command[] = []
  const leaveSquad = () => {
    const q = f.squads.find(x => x.id === from)
    if (!q) return
    const rest = q.pokemonIds.filter(x => x !== id)
    out.push(rest.length ? { type: 'set-squad', faction: f.id, squadId: q.id, pokemonIds: rest } : { type: 'disband-squad', faction: f.id, squadId: q.id })
  }
  if (dest === 'training') return [{ type: 'set-training', faction: f.id, pokemonIds: [...f.training, id] }]
  if (from === 'training') out.push({ type: 'set-training', faction: f.id, pokemonIds: f.training.filter(x => x !== id) })
  else leaveSquad()
  if (dest === 'new') out.push({ type: 'form-squad', faction: f.id, pokemonIds: [id] })
  else if (dest !== 'bench') out.push({ type: 'set-squad', faction: f.id, squadId: dest, pokemonIds: [...f.squads.find(q => q.id === dest)!.pokemonIds, id] })
  return out
}

/**
 * playtest-4 B1: dropping pokemon `a` onto pokemon `b` of a full squad swaps them (a full squad
 * otherwise refuses every newcomer). `b` makes room first, then takes `a`'s place, then `a` joins.
 */
export function swapCommands(f: Faction, a: string, b: string, max: number): Command[] {
  const from = placeOf(f, a)
  const to = placeOf(f, b)
  const target = f.squads.find(q => q.id === to)
  if (from === to || !target || target.pokemonIds.length < max) return moveCommands(f, a, to)
  const out: Command[] = [{ type: 'set-squad', faction: f.id, squadId: to, pokemonIds: target.pokemonIds.filter(x => x !== b) }]
  const src = f.squads.find(q => q.id === from)
  if (src) out.push({ type: 'set-squad', faction: f.id, squadId: from, pokemonIds: src.pokemonIds.map(x => (x === a ? b : x)) })
  else if (from === 'training') out.push({ type: 'set-training', faction: f.id, pokemonIds: f.training.map(x => (x === a ? b : x)) })
  out.push({ type: 'set-squad', faction: f.id, squadId: to, pokemonIds: [...target.pokemonIds.filter(x => x !== b), a] })
  return out
}

/**
 * playtest-5 I4: moves several pokemon at once. Every place loses the chosen ones first (an emptied
 * squad is disbanded), then the destination takes them in order.
 */
export function bulkMoveCommands(f: Faction, ids: readonly string[], dest: Place): Command[] {
  const moving = ids.filter(id => placeOf(f, id) !== dest)
  if (!moving.length) return []
  const out: Command[] = []
  const gone = (xs: readonly string[]) => xs.filter(x => !moving.includes(x))
  if (dest !== 'training' && f.training.some(x => moving.includes(x))) out.push({ type: 'set-training', faction: f.id, pokemonIds: gone(f.training) })
  for (const q of f.squads) {
    if (q.id === dest || !q.pokemonIds.some(x => moving.includes(x))) continue
    const rest = gone(q.pokemonIds)
    out.push(rest.length ? { type: 'set-squad', faction: f.id, squadId: q.id, pokemonIds: rest } : { type: 'disband-squad', faction: f.id, squadId: q.id })
  }
  if (dest === 'training') out.push({ type: 'set-training', faction: f.id, pokemonIds: [...f.training, ...moving] })
  else if (dest === 'new') out.push({ type: 'form-squad', faction: f.id, pokemonIds: [...moving] })
  else if (dest !== 'bench') out.push({ type: 'set-squad', faction: f.id, squadId: dest, pokemonIds: [...f.squads.find(q => q.id === dest)!.pokemonIds, ...moving] })
  return out
}

/** playtest-5 I4: a squad's (or the training slots') members, highest level first. */
export function byLevel(f: Faction, ids: readonly string[]): string[] {
  const lv = (id: string) => f.pokemon.find(p => p.id === id)?.level ?? 0
  return [...ids].sort((a, b) => lv(b) - lv(a))
}

/** Runs `cmds` on a copy: the first rejection reason, or null when all would be accepted. */
function dryRun(game: GameState, cmds: Command[], content: ContentPack): string | null {
  let s = game
  for (const c of cmds) {
    const why = commandBlocker(s, c, content)
    if (why) return why
    s = issueCommand(s, c, content)
  }
  return null
}

export function Army({ content, game, faction, onCommand }: Props) {
  const [sort, setSort] = useState<SortKey>('level')
  const [error, setError] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [checked, setChecked] = useState<string[]>([])
  const [confirmBulk, setConfirmBulk] = useState(false)
  const [releasing, setReleasing] = useState<string | null>(null)
  const [candyFor, setCandyFor] = useState<string | null>(null)
  // Codex #10 I4: after the picker closes, focus returns to that card's candy button (or the card's name).
  const closeCandy = (id: string) => {
    setCandyFor(null)
    requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>(`[data-mon="${CSS.escape(id)}"]`)
      const target = card?.querySelector<HTMLElement>('button[data-candy]:not(:disabled)') ?? card?.querySelector<HTMLElement>('.mon-name')
      target?.focus()
    })
  }
  // playtest-5 I4: pick several pokemon on the zones, then move them together.
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [bulkDest, setBulkDest] = useState<Place>('bench')
  const max = content.balance.conquest.maxSquadSize
  const slots = trainingSlots(faction, content)
  const cap = squadCap(faction, content)
  const name = (p: PokemonInstance) => content.species[p.species]!.name.ko
  const mon = (id: string) => faction.pokemon.find(p => p.id === id)

  const sorted = useMemo(() => [...faction.pokemon].sort((a, b) => {
    const name = (p: PokemonInstance) => content.species[p.species]!.name.ko
    if (sort === 'dex') return content.species[a.species]!.dex - content.species[b.species]!.dex || b.level - a.level
    if (sort === 'name') return name(a).localeCompare(name(b), 'ko') || b.level - a.level
    return b.level - a.level || content.species[a.species]!.dex - content.species[b.species]!.dex
  }), [faction.pokemon, sort, content])

  const toggleCheck = (id: string) => setChecked(xs => (xs.includes(id) ? xs.filter(x => x !== id) : [...xs, id]))
  const run = (cmds: Command[]) => {
    const why = dryRun(game, cmds, content)
    setError(why ? reasonKo(why) : null)
    if (!why) for (const c of cmds) onCommand(c)
  }
  const moveTo = (id: string, dest: Place) => run(moveCommands(faction, id, dest))
  const recommend = (squadId: string) => run([{ type: 'set-squad', faction: faction.id, squadId, pokemonIds: recommendSquad(faction, squadId, content) }])

  // B1: pointer-event drag (mouse, pen and touch alike); a drop on a member of another place swaps.
  const { drag, start } = usePointerDrag((id, t) => {
    if (t.pid && t.pid !== id) run(swapCommands(faction, id, t.pid, max))
    else if (!t.pid || t.pid !== id) moveTo(id, t.place as Place)
  })
  const over = drag?.over ?? null
  const dropProps = (dest: Place) => ({ 'data-drop': dest })
  const dragProps = (id: string) => ({ onPointerDown: start(id), 'data-dragging': drag?.id === id ? '' : undefined })

  const chip = (id: string) => {
    const p = mon(id)
    if (!p) return null
    if (picking) {
      const on = picked.includes(id)
      return (
        <li key={id} className={`army-chip pickable${on ? ' chosen' : ''}${canBattle(p, game.turn) ? '' : ' fainted'}`} data-pid={id}>
          <button type="button" aria-pressed={on} aria-label={`${name(p)} Lv${p.level} 고르기`} onClick={() => setPicked(xs => (on ? xs.filter(x => x !== id) : [...xs, id]))}>
            <Sprite species={p.species} content={content} size={36} />
            <small>Lv{p.level}</small>
          </button>
        </li>
      )
    }
    return (
      <li key={id} className={`army-chip${canBattle(p, game.turn) ? '' : ' fainted'}`} {...dragProps(id)} data-pid={id} title={`${name(p)} Lv${p.level}`}>
        <Sprite species={p.species} content={content} size={36} />
        <small>Lv{p.level}</small>
      </li>
    )
  }
  const bench = faction.pokemon.filter(p => placeOf(faction, p.id) === 'bench').sort((a, b) => b.level - a.level)
  const places: { id: Place; label: string }[] = [
    { id: 'bench', label: '대기' },
    ...faction.squads.map((q, i) => ({ id: q.id, label: `${i + 1}부대` })),
    ...(faction.squads.length < cap ? [{ id: 'new', label: '새 부대' }] : []),
    ...(slots > 0 ? [{ id: 'training', label: '훈련' }] : []),
  ]
  const placeLabel = (pl: Place) => places.find(x => x.id === pl)?.label ?? pl

  return (
    <section className={`panel army${drag ? ' dragging' : ''}`} aria-labelledby="army-title" onDragStart={e => e.preventDefault()}>
      <h3 id="army-title">
        포켓몬·부대 <small>보유 {rosterCount(faction, content)} / {rosterCap(faction, content.balance)}{faction.pokemon.length > rosterCount(faction, content) ? ` (+전설 ${faction.pokemon.length - rosterCount(faction, content)})` : ''} · 부대 {faction.squads.length}/{cap} · 부대마다 최대 {max}마리</small>
      </h3>
      <p className="hint">포켓몬 그림을 부대·훈련·대기 칸으로 끌어 놓거나, 카드의 “배치” 목록에서 고르세요.</p>
      {/* B1: the reason stays in view wherever the drop happened. */}
      {error && (
        <p className="army-toast" role="alert">
          {error} <small>가득 찬 부대에는 부대원 위에 놓으면 맞바꿉니다.</small>{' '}
          <button type="button" className="small" onClick={() => setError(null)}>닫기</button>
        </p>
      )}

      {/* playtest-5 I4: several at once. */}
      <div className="bulk-move" role="group" aria-label="여러 마리 옮기기">
        <button type="button" className="small" aria-pressed={picking} onClick={() => { setPicking(x => !x); setPicked([]) }}>{picking ? '고르기 끝내기' : '여러 마리 옮기기'}</button>
        {picking && (
          <>
            <small>{picked.length ? `${picked.length}마리 골랐습니다.` : '옮길 포켓몬을 누르세요.'}</small>
            <label>옮길 곳{' '}
              <select value={bulkDest} onChange={e => setBulkDest(e.target.value)}>
                {places.map(pl => <option key={pl.id} value={pl.id}>{pl.label}</option>)}
              </select>
            </label>
            <button type="button" className="small primary" disabled={!picked.length} onClick={() => {
              const why = dryRun(game, bulkMoveCommands(faction, picked, bulkDest), content)
              run(bulkMoveCommands(faction, picked, bulkDest))
              if (!why) { setPicked([]); setPicking(false) }
            }}>{picked.length}마리 옮기기</button>
          </>
        )}
      </div>

      <div className="army-zones">
        {faction.squads.map((q, i) => (
          <section key={q.id} className={`army-zone${over === q.id ? ' over' : ''}`} aria-label={`${i + 1}부대`} {...dropProps(q.id)}>
            <header>
              <strong>{i + 1}부대</strong>
              <small>{content.nodeIndex[q.nodeId]?.node.name}{q.voyage ? ' (항해 중)' : ''} · {q.pokemonIds.length}/{max} · 평균 Lv{Math.round(q.pokemonIds.reduce((a, id) => a + (mon(id)?.level ?? 0), 0) / Math.max(1, q.pokemonIds.length))}</small>
              <button type="button" className="small" disabled={!!q.voyage} onClick={() => recommend(q.id)}>추천 편성</button>
              <button type="button" className="small" disabled={!!q.voyage} aria-label={`${i + 1}부대 레벨순 정렬`} onClick={() => run([{ type: 'set-squad', faction: faction.id, squadId: q.id, pokemonIds: byLevel(faction, q.pokemonIds) }])}>레벨순</button>
              <button type="button" className="small" disabled={!!q.voyage} onClick={() => run([{ type: 'disband-squad', faction: faction.id, squadId: q.id }])}>해산</button>
            </header>
            <ul className="army-chips">{q.pokemonIds.map(chip)}</ul>
          </section>
        ))}
        {faction.squads.length < cap && (
          <section className={`army-zone new${over === 'new' ? ' over' : ''}`} aria-label="새 부대" {...dropProps('new')}>
            <header><strong>새 부대</strong><small>여기에 놓으면 본거지에서 편성</small></header>
          </section>
        )}
        <section className={`army-zone training${over === 'training' ? ' over' : ''}`} aria-label="훈련 슬롯" {...dropProps('training')}>
          <header>
            <strong>🏋️ 훈련</strong>
            <small>{slots ? `${faction.training.length}/${slots}칸 · 상위 ${content.balance.roster.training.teamSize}마리 포켓몬의 평균 레벨까지 따라붙습니다 · 그 위로는 매달 다음 레벨의 ${Math.round((content.balance.buildings['training-ground']?.effect[(faction.buildings['training-ground'] ?? 1) - 1] ?? 0) * 100)}% · 그동안 전투 불가` : '훈련장을 지으면 열립니다'}</small>
          </header>
          <ul className="army-chips">{faction.training.map(chip)}</ul>
        </section>
        <section className={`army-zone bench${over === 'bench' ? ' over' : ''}`} aria-label="대기" {...dropProps('bench')}>
          <header><strong>대기</strong><small>{bench.length}마리</small></header>
          <ul className="army-chips">{bench.map(p => chip(p.id))}</ul>
        </section>
      </div>

      <div className="army-tools">
        <label>정렬
          <select value={sort} onChange={e => setSort(e.target.value as SortKey)}>
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button type="button" className="small" aria-pressed={selecting} onClick={() => { setSelecting(x => !x); setChecked([]); setConfirmBulk(false) }}>
          {selecting ? '선택 끝내기' : '방출할 포켓몬 선택'}
        </button>
        {selecting && (confirmBulk ? (
          <span role="group" aria-label="일괄 방출 확인">
            <small>{checked.length}마리를 방출합니다. 되돌릴 수 없습니다.</small>{' '}
            <button type="button" className="small danger" onClick={() => { for (const id of checked) onCommand({ type: 'release-pokemon', faction: faction.id, pokemonId: id }); setChecked([]); setConfirmBulk(false); setSelecting(false) }}>방출 확인</button>{' '}
            <button type="button" className="small" autoFocus onClick={() => setConfirmBulk(false)}>취소</button>
          </span>
        ) : (
          <button type="button" className="small danger" disabled={checked.length === 0} onClick={() => setConfirmBulk(true)}>선택한 {checked.length}마리 방출</button>
        ))}
      </div>

      <ul className="roster mon-cards">
        {sorted.map(p => {
          const sp = content.species[p.species]!
          const place = placeOf(faction, p.id)
          const info = speciesInfo(sp, content, faction.league.champion, faction.buildings['research-lab'] ?? 0, stoneAlternativePrice(faction, content))
          const candy = (faction.resources[content.balance.roster.rareCandyResource] ?? 0) > 0
          return (
            <li key={p.id} data-mon={p.id} className={`mon-card${place === 'training' ? ' training' : ''}${selecting ? ' selectable' : ''}${checked.includes(p.id) ? ' checked' : ''}`} {...(selecting ? {} : dragProps(p.id))}
              // playtest-3 9C: while choosing pokemon to release, a click anywhere on the card toggles it (controls keep their own clicks).
              onClick={selecting ? e => { if (!(e.target as HTMLElement).closest('button, select, input, label')) toggleCheck(p.id) } : undefined}>
              {selecting && (
                <input type="checkbox" aria-label={`${sp.name.ko} 방출 선택`} checked={checked.includes(p.id)}
                  onChange={() => toggleCheck(p.id)} />
              )}
              <Sprite species={p.species} content={content} size={48} />
              <div className="mon-body">
                <div className="mon-head">
                  <span className="mon-name" tabIndex={-1}>{sp.name.ko}</span>
                  <Gender gender={p.gender} />
                  <span>Lv{p.level}</span>
                  <span className={canBattle(p, game.turn) ? '' : 'fainted'}>HP {p.hp}/{maxHp(sp, p.level, content.balance)}</span>
                  <label className="mon-place">배치
                    <select value={place} aria-label={`${sp.name.ko} 배치`} onChange={e => moveTo(p.id, e.target.value)}>
                      {places.map(pl => <option key={pl.id} value={pl.id}>{placeLabel(pl.id)}</option>)}
                    </select>
                  </label>
                </div>
                <ul className="mon-moves">
                  {battleMovesFor(sp, content, faction.league.champion).map(bm => {
                    const m = moveView(bm.id, content)
                    return m ? <li key={bm.id}><TypeMark type={m.type} size={16} /> {m.name} <small>{bm.power || '-'}</small></li> : null
                  })}
                </ul>
                <div className="mon-evo"><small>{info.evolution}</small>
                  {candy && (() => {
                    const cmd: Command = { type: 'use-rare-candy', faction: faction.id, pokemonId: p.id }
                    const blocker = commandBlocker(game, cmd, content)
                    if (candyFor === p.id && blocker === null) return <CandyPicker content={content} game={game} factionId={faction.id} mon={p} onCommand={onCommand} onClose={() => closeCandy(p.id)} />
                    return <button type="button" className="small" data-candy disabled={blocker !== null} aria-label={`${sp.name.ko} 이상한사탕 사용`} onClick={() => setCandyFor(p.id)}>이상한사탕</button>
                  })()}
                  {sp.evolution.to.filter(l => l.trigger === 'stone' || l.trigger === 'trade').map(l => {
                    const cmd: Command = { type: 'evolve', faction: faction.id, pokemonId: p.id, into: l.species }
                    const blocker = commandBlocker(game, cmd, content)
                    const why = `why-evo-${p.id}-${l.species}`
                    return (
                      <span key={l.species}>
                        <button type="button" className="small" disabled={blocker !== null} aria-describedby={blocker ? why : undefined} onClick={() => onCommand(cmd)}>
                          {TRIGGER_KO[l.trigger]} 진화: {content.species[l.species]?.name.ko}
                        </button>
                        <Reason id={why} reason={blocker} />
                      </span>
                    )
                  })}
                  <span className="release">
                    {releasing === p.id ? (
                      <span role="group" aria-label={`${sp.name.ko} 방출 확인`}>
                        <small>되돌릴 수 없습니다.</small>{' '}
                        <button type="button" className="small danger" onClick={() => { setReleasing(null); onCommand({ type: 'release-pokemon', faction: faction.id, pokemonId: p.id }) }}>방출 확인</button>{' '}
                        <button type="button" className="small" autoFocus onClick={() => setReleasing(null)}>취소</button>
                      </span>
                    ) : (
                      <button type="button" className="small" aria-label={`${sp.name.ko} 방출`} onClick={() => setReleasing(p.id)}>방출</button>
                    )}
                  </span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      {drag && (() => {
        const p = mon(drag.id)
        return p ? (
          <div className="drag-ghost" aria-hidden="true" style={{ left: drag.x, top: drag.y }}>
            <Sprite species={p.species} content={content} size={40} />
          </div>
        ) : null
      })()}
    </section>
  )
}
