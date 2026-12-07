/** Settings button at the top right (playtest-4 U1): theme, and the tutorial again (U4). */
import { useEffect, useRef, useState } from 'react'
import type { Sound, ThemeChoice } from '../settings.ts'

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: '시스템 설정' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
]

export function SettingsMenu({ theme, onTheme, onTutorial, title, onTitle, fx, sound }: { theme: ThemeChoice; onTheme: (t: ThemeChoice) => void; onTutorial?: () => void; title?: boolean; onTitle?: (on: boolean) => void; fx?: { cutInShort: boolean; setCutInShort: (on: boolean) => void; reduceFx: boolean; setReduceFx: (on: boolean) => void }; sound?: { bgm: Sound; setBgm: (v: Sound) => void; sfx: Sound; setSfx: (v: Sound) => void; cryOnce: boolean; setCryOnce: (on: boolean) => void } }) {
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
          {fx && (
            <fieldset>
              <legend>전투 연출</legend>
              <label className="settings-check"><input type="checkbox" checked={fx.cutInShort} onChange={e => fx.setCutInShort(e.target.checked)} /> 같은 기술의 컷인은 두 번째부터 짧게</label>
              <label className="settings-check"><input type="checkbox" checked={fx.reduceFx} onChange={e => fx.setReduceFx(e.target.checked)} /> 강한 연출 줄이기</label>
            </fieldset>
          )}
          {sound && (
            <fieldset>
              <legend>소리</legend>
              <SoundRow label="배경 음악" value={sound.bgm} onChange={sound.setBgm} />
              <SoundRow label="효과음(전설 울음소리)" value={sound.sfx} onChange={sound.setSfx} />
              <label className="settings-check"><input type="checkbox" checked={sound.cryOnce} onChange={e => sound.setCryOnce(e.target.checked)} /> 전설 울음소리는 한 번만 (전투마다 처음 전용 기술을 쓸 때)</label>
            </fieldset>
          )}
          {onTutorial && <button type="button" onClick={() => { setOpen(false); onTutorial() }}>처음 설명 다시 보기</button>}
        </div>
      )}
    </div>
  )
}

/** playtest-7 C5: one sound channel — on/off and volume (0–100%), saved in Settings. */
function SoundRow({ label, value, onChange }: { label: string; value: Sound; onChange: (v: Sound) => void }) {
  return (
    <div className="sound-row">
      <label className="settings-check"><input type="checkbox" checked={value.on} onChange={e => onChange({ ...value, on: e.target.checked })} /> {label}</label>
      <input type="range" min={0} max={100} step={5} value={Math.round(value.volume * 100)} disabled={!value.on}
        aria-label={`${label} 음량`} aria-valuetext={`${Math.round(value.volume * 100)}%`}
        onChange={e => onChange({ ...value, volume: Number(e.target.value) / 100 })} />
      <span className="sound-value" aria-hidden="true">{Math.round(value.volume * 100)}%</span>
    </div>
  )
}
