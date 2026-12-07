/**
 * Player settings kept in this browser (playtest-4 U1, U4): theme and whether the tutorial was
 * seen. localStorage may be unavailable (private mode, blocked storage): every read and write is
 * guarded and the app works with the defaults (system theme, tutorial shown once per session).
 */
import { useCallback, useEffect, useState } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
const KEY = { theme: 'poke-war:theme', tutorial: 'poke-war:tutorial-seen', title: 'poke-war:title', cutInShort: 'poke-war:cutin-short', reduceFx: 'poke-war:reduce-fx', bgm: 'poke-war:bgm', sfx: 'poke-war:sfx', cryOnce: 'poke-war:cry-once' } as const

function read(key: string): string | null {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch { /* storage unavailable: the choice lasts for this page only */ }
}

export function applyTheme(choice: ThemeChoice, root: HTMLElement = document.documentElement) {
  if (choice === 'system') delete root.dataset.theme
  else root.dataset.theme = choice
}

export function useSettings() {
  const [theme, setThemeState] = useState<ThemeChoice>(() => {
    const v = read(KEY.theme)
    return v === 'light' || v === 'dark' ? v : 'system'
  })
  const [tutorialSeen, setTutorialSeenState] = useState(() => read(KEY.tutorial) === '1')
  // playtest-5 T1: the animated title on every launch unless turned off in Settings.
  const [title, setTitleState] = useState(() => read(KEY.title) !== 'off')
  useEffect(() => { applyTheme(theme) }, [theme])
  const setTheme = useCallback((t: ThemeChoice) => { setThemeState(t); write(KEY.theme, t === 'system' ? null : t) }, [])
  const setTutorialSeen = useCallback((seen: boolean) => { setTutorialSeenState(seen); write(KEY.tutorial, seen ? '1' : null) }, [])
  const setTitle = useCallback((on: boolean) => { setTitleState(on); write(KEY.title, on ? null : 'off') }, [])
  // phase 12 L2: repeated cut-ins of the same move run short (default on); fewer strong effects (default off).
  const [cutInShort, setCutInShortState] = useState(() => read(KEY.cutInShort) !== 'off')
  const setCutInShort = useCallback((on: boolean) => { setCutInShortState(on); write(KEY.cutInShort, on ? null : 'off') }, [])
  const [reduceFx, setReduceFxState] = useState(() => read(KEY.reduceFx) === '1')
  const setReduceFx = useCallback((on: boolean) => { setReduceFxState(on); write(KEY.reduceFx, on ? '1' : null) }, [])
  // playtest-7 C5: music and sound effects, each on/off with a volume ("on:0.5" / "off:0.5").
  const [bgm, setBgmState] = useState(() => readSound(KEY.bgm, 0.5))
  const [sfx, setSfxState] = useState(() => readSound(KEY.sfx, 0.7))
  const setBgm = useCallback((v: Sound) => { setBgmState(v); write(KEY.bgm, `${v.on ? 'on' : 'off'}:${v.volume}`) }, [])
  const setSfx = useCallback((v: Sound) => { setSfxState(v); write(KEY.sfx, `${v.on ? 'on' : 'off'}:${v.volume}`) }, [])
  // playtest-8 S2: a legend's cry only the first time it uses a signature move in a battle (default on).
  const [cryOnce, setCryOnceState] = useState(() => read(KEY.cryOnce) !== 'off')
  const setCryOnce = useCallback((on: boolean) => { setCryOnceState(on); write(KEY.cryOnce, on ? null : 'off') }, [])
  return { theme, setTheme, tutorialSeen, setTutorialSeen, title, setTitle, cutInShort, setCutInShort, reduceFx, setReduceFx, bgm, setBgm, sfx, setSfx, cryOnce, setCryOnce }
}

export interface Sound { on: boolean; volume: number }

/** "on:0.4" → { on, volume }; anything else → on at the default volume. */
export function parseSound(raw: string | null, fallback: number): Sound {
  const m = raw?.match(/^(on|off):(\d(?:\.\d+)?)$/)
  if (!m) return { on: true, volume: fallback }
  return { on: m[1] === 'on', volume: Math.min(1, Math.max(0, Number(m[2]))) }
}
function readSound(key: string, fallback: number): Sound { return parseSound(read(key), fallback) }
