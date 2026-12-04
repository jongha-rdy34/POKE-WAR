/** Settings button at the top right (playtest-4 U1): theme, and the tutorial again (U4). */
import { useEffect, useRef, useState } from 'react'
import type { ThemeChoice } from '../settings.ts'

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: '시스템 설정' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
]

export function SettingsMenu({ theme, onTheme, onTutorial, title, onTitle }: { theme: ThemeChoice; onTheme: (t: ThemeChoice) => void; onTutorial?: () => void; title?: boolean; onTitle?: (on: boolean) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div className="settings" ref={box}>
      <button type="button" aria-expanded={open} aria-controls="settings-panel" onClick={() => setOpen(o => !o)}>⚙️ 설정</button>
      {open && (
        <div id="settings-panel" className="settings-panel" role="group" aria-label="설정">
          <fieldset>
            <legend>화면 테마</legend>
            {THEMES.map(t => (
              <label key={t.value}><input type="radio" name="theme" checked={theme === t.value} onChange={() => onTheme(t.value)} /> {t.label}</label>
            ))}
          </fieldset>
          {onTitle && <label className="settings-check"><input type="checkbox" checked={!!title} onChange={e => onTitle(e.target.checked)} /> 시작할 때 타이틀 화면</label>}
          {onTutorial && <button type="button" onClick={() => { setOpen(false); onTutorial() }}>처음 설명 다시 보기</button>}
        </div>
      )}
    </div>
  )
}
