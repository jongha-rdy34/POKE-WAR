/**
 * playtest-7 C4: use several rare candies at once. −/+, 최대, or type a number; capped by the
 * stock and the levels left to 100. Shows the result level and any evolution before sending one
 * `use-rare-candy` command with `count`.
 */
import { useEffect, useRef, useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { Command, GameState, PokemonInstance } from '../../core/types.ts'
import { rareCandyMax, rareCandyPreview } from '../../systems/roster/evolution.ts'

interface Props {
  content: ContentPack
  game: GameState
  factionId: string
  mon: PokemonInstance
  onCommand: (cmd: Command) => void
  onClose: () => void
}

export function CandyPicker({ content, game, factionId, mon, onCommand, onClose }: Props) {
  const max = rareCandyMax(game, factionId, mon.id, content)
  const [count, setCount] = useState(Math.min(1, max))
  // Codex #10 I4: focus goes into the count when the picker opens.
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  const n = Math.max(0, Math.min(max, count))
  const name = content.species[mon.species]!.name.ko
  const after = n > 0 ? rareCandyPreview(game, factionId, mon.id, n, content) : null
  const evolves = after && after.species !== mon.species ? content.species[after.species]?.name.ko : null
  return (
    <span className="candy-picker" role="group" aria-label={`${name} 이상한사탕 개수`} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      <button type="button" className="small" aria-label="하나 줄이기" disabled={n <= 1} onClick={() => setCount(n - 1)}>−</button>
      <input ref={input} type="number" min={1} max={max} value={n} aria-label="사용할 개수" className="candy-count"
        onChange={e => setCount(Math.floor(Number(e.target.value) || 0))} />
      <button type="button" className="small" aria-label="하나 늘리기" disabled={n >= max} onClick={() => setCount(n + 1)}>+</button>
      <button type="button" className="small" disabled={n >= max} onClick={() => setCount(max)}>최대({max})</button>
      {after && <small className="candy-preview" aria-live="polite">Lv{mon.level} → Lv{after.level}{evolves ? ` · ${evolves}(으)로 진화` : ''}</small>}
      <button type="button" className="small" disabled={n < 1} onClick={() => { onCommand({ type: 'use-rare-candy', faction: factionId, pokemonId: mon.id, count: n }); onClose() }}>{n}개 사용</button>
      <button type="button" className="small" onClick={onClose}>취소</button>
    </span>
  )
}
