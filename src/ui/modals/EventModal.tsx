/** One big event at a time as a modal (docs/design/08-playtest-2.md E): sprite, words, confirm. */
import { useEffect, useRef } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { Highlight } from '../highlights.ts'
import { Sprite } from '../map/Sprite.tsx'

export function EventModal({ content, event, left, onClose }: { content: ContentPack; event: Highlight; left: number; onClose: () => void }) {
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => { ok.current?.focus() }, [event])
  return (
    <div className="modal-backdrop" onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
      <div className={`event-modal tone-${event.tone}`} role="dialog" aria-modal="true" aria-labelledby="event-title" aria-describedby="event-text">
        {event.species && <div className="event-art"><Sprite species={event.species} content={content} size={120} /></div>}
        <h2 id="event-title">{event.title}</h2>
        <p id="event-text">{event.text}</p>
        <button ref={ok} type="button" className="primary" onClick={onClose}>확인{left > 0 ? ` (${left}개 더)` : ''}</button>
      </div>
    </div>
  )
}
