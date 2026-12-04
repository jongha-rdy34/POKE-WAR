/**
 * Title screen (playtest-5 T1): a full-screen animated logo; any key, click or tap moves on to
 * region selection. Motion follows the reduced-motion setting (CSS). It is one big button, so
 * keyboard and screen reader users reach it as well.
 */
import { useEffect, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'

const LOGO = 'POKÉ WAR'

export function Title({ onDone }: { onDone: () => void }) {
  const btn = useRef<HTMLButtonElement>(null)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    btn.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (!e.repeat) { e.preventDefault(); done.current() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return createPortal(
    <button ref={btn} type="button" className="title-screen" aria-label="POKÉ WAR — 시작하려면 누르세요" onClick={() => done.current()}>
      <span className="title-ball" aria-hidden="true" />
      <span className="title-logo" aria-hidden="true">
        {[...LOGO].map((c, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{c === ' ' ? ' ' : c}</span>)}
      </span>
      <span className="title-sub" aria-hidden="true">세 지역의 패권을 건 포켓몬 전쟁</span>
      <span className="title-press" aria-hidden="true">아무 키나 누르거나 화면을 누르세요</span>
    </button>,
    document.body,
  )
}
