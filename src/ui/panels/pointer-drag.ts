/**
 * B1: moving pokemon between squads with pointer events instead of HTML5 drag and drop.
 * HTML5 drag depends on the browser and the input (touch screens, some webviews and Safari
 * versions never fire it reliably), and a page that cannot scroll while dragging cannot reach
 * the bench of a long roster. Pointer events behave the same with a mouse, a pen or a finger.
 *
 * Drop targets carry `data-drop="<place>"`; a pokemon under the pointer carries `data-pid`.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

export type DropTarget = { place: string; pid: string | null }
export type DragState = { id: string; x: number; y: number; over: string | null }

const START_DISTANCE = 6
const EDGE = 64
const SCROLL_STEP = 14
const INTERACTIVE = 'button, select, input, textarea, a, label, summary, details'

/** The drop zone and the pokemon (if any) under a viewport point. */
export function targetAt(x: number, y: number, doc: Document = document): DropTarget | null {
  const el = doc.elementFromPoint(x, y)
  const zone = el?.closest<HTMLElement>('[data-drop]')
  if (!zone) return null
  const pid = el?.closest<HTMLElement>('[data-pid]')
  return { place: zone.dataset.drop!, pid: pid && zone.contains(pid) ? pid.dataset.pid! : null }
}

/** Speed for scrolling the page while the pointer is near the top or bottom edge. */
export function edgeScroll(y: number, height: number): number {
  if (y < EDGE) return -SCROLL_STEP
  if (y > height - EDGE) return SCROLL_STEP
  return 0
}

/**
 * `ignore`: presses starting on these never drag (default: form controls). The formation grid
 * (playtest-5 B4) is made of buttons, so it passes '' and keeps the click for tap-to-move.
 */
export function usePointerDrag(onDrop: (id: string, target: DropTarget) => void, ignore: string = INTERACTIVE) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const onDropRef = useRef(onDrop)
  useEffect(() => { onDropRef.current = onDrop })
  const cleanup = useRef<(() => void) | null>(null)
  useEffect(() => () => cleanup.current?.(), [])

  const start = useCallback((id: string) => (e: ReactPointerEvent) => {
    if (e.button !== 0 || (ignore && (e.target as Element).closest(ignore))) return
    // Codex #8-1: one drag at a time; another finger or pen cannot take over the one in progress.
    if (cleanup.current) return
    // Codex #7-1: only the pointer that started the drag moves or ends it.
    const pointer = e.pointerId
    const x0 = e.clientX
    const y0 = e.clientY
    let active = false
    let last = { x: x0, y: y0 }
    let timer: number | null = null
    const scrollLoop = () => {
      const dy = edgeScroll(last.y, window.innerHeight)
      if (dy) window.scrollBy(0, dy)
      timer = window.setTimeout(scrollLoop, 16)
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      last = { x: ev.clientX, y: ev.clientY }
      if (!active && Math.hypot(ev.clientX - x0, ev.clientY - y0) < START_DISTANCE) return
      if (!active) { active = true; scrollLoop() }
      ev.preventDefault()
      setDrag({ id, x: ev.clientX, y: ev.clientY, over: targetAt(ev.clientX, ev.clientY)?.place ?? null })
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      const target = active ? targetAt(ev.clientX, ev.clientY) : null
      const wasActive = active
      end()
      if (wasActive) {
        // The click that follows a drag must not also toggle or open what was under the pointer.
        window.addEventListener('click', swallow, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
      }
      if (target) onDropRef.current(id, target)
    }
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointer) end() }
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') end() }
    const end = () => {
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key)
      cleanup.current = null
      setDrag(null)
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key)
    cleanup.current = end
  }, [ignore])

  return { drag, start }
}

function swallow(e: Event) { e.stopPropagation(); e.preventDefault() }
