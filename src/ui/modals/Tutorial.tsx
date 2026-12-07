/**
 * First-run walkthrough (playtest-4 U4): one card per menu, Next / Back / Skip. Shown when a game
 * starts and the tutorial was never finished; reopened from Settings. Same dialog behaviour as the
 * event modal: rendered outside the app (the app is inert meanwhile), Tab stays inside, Esc skips,
 * focus returns to where it was.
 * playtest-5 I1: each card spotlights the part of the screen it explains (the rest is dimmed, the
 * part outlined, the card placed next to it) and the page cannot scroll until the walkthrough ends.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { ContentPack } from '../../content/load.ts'

type Page = { title: string; icon: string; text: string; target: string }

/** The cards; numbers come from balance (playtest-5 I2). */
export function tutorialPages(content: ContentPack): Page[] {
  const T = content.balance.roster.training
  return TUTORIAL.map(p => (p.title === '훈련'
    ? { ...p, text: `훈련장을 지으면 훈련 칸이 생깁니다. 훈련 중인 포켓몬은 싸울 수 없지만, 상위 ${T.teamSize}마리 포켓몬의 평균 레벨까지 몇 달 만에 따라붙습니다(훈련장 Lv${T.catchUpTurns.length}면 ${T.catchUpTurns.at(-1)}개월).` }
    // playtest-8 S3: how several squads on one node defend.
    : p.title === '포켓몬·부대' ? { ...p, text: `${p.text} ${defenceRule(content)}` }
    : p))
}

/** playtest-8 S3 (the existing rule, now written down): every squad on a node defends together. */
export function defenceRule(content: ContentPack): string {
  return `한 거점에 부대가 여럿이면 모든 부대를 합쳐 레벨이 높은 순서로 최대 ${content.balance.battle.grids.war!.maxUnits}마리가 방어합니다.`
}

const TUTORIAL: Page[] = [
  { icon: '🗺️', title: '지도', target: '.map-frame', text: '세 지역의 거점과 길이 보입니다. 거점을 누르면 오른쪽 카드에 주인, 출현 포켓몬, 체육관, 할 수 있는 행동이 나옵니다. 지도 오른쪽 위에서 부대를 고르면 갈 수 있는 곳(초록)과 침공할 수 있는 곳(빨강)이 표시됩니다.' },
  { icon: '💰', title: '자원', target: '.resource-bar', text: '위쪽 줄에 자원과 한 달 수지가 있습니다. 각 자원 옆 “?”를 누르면 어디에 쓰는지 볼 수 있습니다. 열매가 모자라면 안정도가 떨어지니 조심하세요.' },
  { icon: '🎒', title: '포켓몬·부대', target: '#tab-army', text: '포켓몬을 부대·훈련·대기 칸으로 끌어 놓아 편성합니다(카드의 “배치” 목록으로도 됩니다). 부대가 한 달에 한 칸씩 움직이고, 체육관 도전과 침공도 부대 단위로 합니다. 가득 찬 부대는 부대원 위에 놓으면 맞바꿉니다.' },
  { icon: '🏋️', title: '훈련', target: '#tab-army', text: '' }, // written by tutorialPages from balance
  { icon: '🌿', title: '조우', target: '#tab-encounters', text: '열린 거점마다 매달 야생 포켓몬이 나타납니다. 몬스터볼로 잡거나 넘기세요. 거점 카드에서 원티드 포켓몬(최대 3종)을 고르면 그 포켓몬이 더 자주 나오고, 가끔 생기는 확정 포획 이벤트도 원티드 중에서 나옵니다.' },
  { icon: '🏠', title: '건물', target: '#tab-buildings', text: '본거지에 건물을 짓고 올립니다. 포켓몬센터(회복), 열매 농장, 훈련장 등이 있고, 배지를 모으면 더 지을 수 있습니다.' },
  { icon: '🏆', title: '리그·퀘스트', target: '#tab-league', text: '자기 지역 체육관 8곳을 이기면 사천왕에 한 명씩 도전할 수 있습니다. 넷을 모두 이기면 다른 지역을 침공할 수 있고 챔피언에 도전합니다. 트레이너마다 퀘스트도 있습니다.' },
  { icon: '📰', title: '소식지', target: '#tab-news', text: '다른 진영의 전투, 반란·봉기, 수도 함락 같은 소식이 모입니다. 큰 사건은 알림 창으로도 알려 줍니다.' },
  { icon: '📅', title: '다음 달', target: '.turn-bar .primary', text: '할 일을 마치면 오른쪽 위 “다음 달”을 누르세요. 월말에 수입·회복·훈련·AI 행동이 처리되고 자동 저장됩니다. 이 설명은 ⚙️ 설정에서 다시 볼 수 있습니다.' },
]

/** `fallbackFocus`: where focus goes when the opener is gone (the settings panel closes as it opens this; Codex #7-3). */
export function Tutorial({ content, onClose, fallbackFocus }: { content: ContentPack; onClose: () => void; fallbackFocus?: () => HTMLElement | null }) {
  const [pages] = useState(() => tutorialPages(content))
  const [step, setStep] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [returnTo] = useState<HTMLElement | null>(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null))
  const dialog = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const close = useRef(onClose)
  const fallback = useRef(fallbackFocus)
  useEffect(() => { close.current = onClose; fallback.current = fallbackFocus })
  useEffect(() => { next.current?.focus() }, [step])
  // Spotlight: bring the explained part into view, then measure it (again on resize).
  const target = pages[step]!.target
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(target)
    if (!el) { const f = requestAnimationFrame(() => setRect(null)); return () => cancelAnimationFrame(f) }
    el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    // Follow the part every frame: pictures loading or the scrollbar going away move it after the first measure.
    let frame = 0
    const measure = () => {
      const r = el.getBoundingClientRect()
      setRect(old => (old && old.x === r.x && old.y === r.y && old.width === r.width && old.height === r.height ? old : r))
      frame = requestAnimationFrame(measure)
    }
    frame = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frame)
  }, [target])
  // The screen stays put while the walkthrough is open.
  useEffect(() => {
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => { root.style.overflow = before }
  }, [])
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close.current() } }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      queueMicrotask(() => (returnTo?.isConnected ? returnTo : fallback.current?.())?.focus())
    }
  }, [returnTo])
  const trap = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !dialog.current) return
    const items = [...dialog.current.querySelectorAll<HTMLElement>('button')].filter(x => !x.hasAttribute('disabled'))
    const first = items[0]
    const last = items.at(-1)
    if (!first || !last) return
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
  const page = pages[step]!
  const lastStep = step === pages.length - 1
  const PAD = 6
  const below = rect ? rect.bottom + 300 < window.innerHeight || rect.top < 300 : false
  const cardStyle: CSSProperties | undefined = rect ? {
    position: 'fixed',
    left: Math.max(12, Math.min(rect.left, window.innerWidth - 432)),
    ...(below ? { top: Math.min(rect.bottom + PAD + 12, window.innerHeight - 280) } : { bottom: window.innerHeight - rect.top + PAD + 12 }),
  } : undefined
  return createPortal(
    <div className={`modal-backdrop${rect ? ' spotlit' : ''}`}>
      {rect && <div className="spotlight" aria-hidden="true" style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }} />}
      <div ref={dialog} style={cardStyle} className="event-modal tutorial" role="dialog" aria-modal="true" aria-labelledby="tutorial-title" aria-describedby="tutorial-text" onKeyDown={trap}>
        <p className="tutorial-step" aria-hidden="true">{step + 1} / {pages.length}</p>
        <div className="tutorial-icon" aria-hidden="true">{page.icon}</div>
        <h2 id="tutorial-title">{page.title}</h2>
        <p id="tutorial-text">{page.text}</p>
        <div className="tutorial-actions">
          <button type="button" onClick={onClose}>건너뛰기</button>
          <button type="button" disabled={step === 0} onClick={() => setStep(s => s - 1)}>이전</button>
          <button ref={next} type="button" className="primary" onClick={() => (lastStep ? onClose() : setStep(s => s + 1))}>{lastStep ? '시작하기' : '다음'}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
