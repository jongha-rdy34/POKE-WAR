/**
 * One big event at a time as a modal (docs/design/08-playtest-2.md E): sprite, words, confirm.
 * Codex #5-3: rendered outside the app (the app is `inert` meanwhile, see App), Tab / Shift+Tab stay
 * inside the dialog, Esc closes from anywhere, the next event refocuses the confirm button and
 * closing the last one returns focus to where it was before the modal opened.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { ContentPack } from '../../content/load.ts'
import type { Highlight } from '../highlights.ts'
import { Sprite } from '../map/Sprite.tsx'

export function EventModal({ content, event, left, onClose, onStory }: { content: ContentPack; event: Highlight; left: number; onClose: () => void; onStory?: () => void }) {
  const dialog = useRef<HTMLDivElement>(null)
  const ok = useRef<HTMLButtonElement>(null)
  // Codex #6-1: the control to return to is taken at the first render, before this modal moves focus.
  const [returnTo] = useState<HTMLElement | null>(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null))
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  // Focus the confirm button for every event.
  useEffect(() => { ok.current?.focus() }, [event])
  // Mount: remember the focused control and listen for Esc anywhere; unmount: give focus back.
  useEffect(() => {
    const before = returnTo
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close.current() } }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // After the app leaves `inert` (same commit), give focus back.
      // Codex #8-3: a control that went away or was disabled meanwhile (the game ended) cannot take
      // focus; the first live control of the top bar does instead.
      queueMicrotask(() => {
        const live = (el: HTMLElement | null | undefined) => !!el && el.isConnected && !el.matches(':disabled')
        const target = live(before) ? before : document.querySelector<HTMLElement>('.turn-bar button:not(:disabled), main button:not(:disabled)')
        target?.focus()
      })
    }
  }, [returnTo])
  const trap = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !dialog.current) return
    const items = [...dialog.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(x => !x.hasAttribute('disabled'))
    if (!items.length) return
    const first = items[0]!
    const last = items[items.length - 1]!
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
  return createPortal(
    <div className="modal-backdrop">
      <div ref={dialog} className={`event-modal tone-${event.tone}${event.ending ? ` ending ${event.ending.won ? 'won' : 'lost'}` : ''}`} role="dialog" aria-modal="true" aria-labelledby="event-title" aria-describedby="event-text" onKeyDown={trap}>
        {event.species && <div className="event-art"><Sprite species={event.species} content={content} size={120} /></div>}
        {event.ending && <div className="ending-burst" aria-hidden="true">{event.ending.won ? '🏆' : '🏳️'}</div>}
        <h2 id="event-title">{event.title}</h2>
        {event.countdown && (
          // playtest-5 I5: months left, as a number and as pips.
          <div className="countdown" aria-label={`남은 기간 ${event.countdown.left}개월`}>
            <span className="countdown-num" aria-hidden="true">{event.countdown.left}</span>
            <span className="countdown-unit" aria-hidden="true">개월 남음</span>
            <span className="countdown-pips" aria-hidden="true">{Array.from({ length: event.countdown.total }, (_, k) => <i key={k} className={k < event.countdown!.left ? 'on' : ''} />)}</span>
          </div>
        )}
        <p id="event-text">{event.text}</p>
        <button ref={ok} type="button" className="primary" onClick={onClose}>확인{left > 0 ? ` (${left}개 더)` : ''}</button>
        {event.ending && onStory && <button type="button" onClick={() => { onClose(); onStory() }}>경위 보기</button>}
      </div>
    </div>,
    document.body,
  )
}
