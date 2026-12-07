/**
 * Phase 15 T1: pick one option of a pending reward (Chosen One stages, Creator's Trial).
 * A dialog over the map (the app is inert meanwhile): focus starts on the first option, Tab stays
 * inside, "나중에" hides it until next month (the reward keeps waiting in the quest panel).
 */
import { useEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { ContentPack } from '../../content/load.ts'
import type { PendingReward, RewardBundle } from '../../core/types.ts'
import { Sprite } from '../map/Sprite.tsx'

export function bundleText(b: RewardBundle, content: ContentPack): string {
  const mons = b.species.map(s => `${content.species[s.id]?.name.ko ?? s.id} Lv${s.level}`)
  return [...mons, ...(b.pokedollar ? [`${b.pokedollar}₽`] : [])].join(' + ') || '없음'
}

export function RewardChoice({ content, reward, onPick, onLater }: { content: ContentPack; reward: PendingReward; onPick: (option: number) => void; onLater: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.querySelector<HTMLButtonElement>('button')?.focus() }, [reward.id])
  const trap = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return
    const items = [...box.current.querySelectorAll<HTMLElement>('button')]
    const first = items[0]!
    const last = items[items.length - 1]!
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
  return createPortal(
    <div className="modal-backdrop">
      <div ref={box} className="event-modal reward-choice tone-good" role="dialog" aria-modal="true" aria-labelledby="reward-title" onKeyDown={trap}>
        <h2 id="reward-title">{reward.title}</h2>
        <p>보상을 하나 고르세요.</p>
        <ul className="reward-options">
          {reward.options.map((b, i) => (
            <li key={i}>
              <button type="button" onClick={() => onPick(i)} aria-label={`${i + 1}번 보상: ${bundleText(b, content)}`}>
                <span className="reward-sprites" aria-hidden="true">{b.species.map(s => <Sprite key={s.id} species={s.id} content={content} size={48} />)}</span>
                <span>{bundleText(b, content)}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="small" onClick={onLater}>나중에 고르기</button>
      </div>
    </div>,
    document.body,
  )
}
