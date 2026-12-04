/**
 * Player settings kept in this browser (playtest-4 U1, U4): theme and whether the tutorial was
 * seen. localStorage may be unavailable (private mode, blocked storage): every read and write is
 * guarded and the app works with the defaults (system theme, tutorial shown once per session).
 */
import { useCallback, useEffect, useState } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
const KEY = { theme: 'poke-war:theme', tutorial: 'poke-war:tutorial-seen' } as const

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
  useEffect(() => { applyTheme(theme) }, [theme])
  const setTheme = useCallback((t: ThemeChoice) => { setThemeState(t); write(KEY.theme, t === 'system' ? null : t) }, [])
  const setTutorialSeen = useCallback((seen: boolean) => { setTutorialSeenState(seen); write(KEY.tutorial, seen ? '1' : null) }, [])
  return { theme, setTheme, tutorialSeen, setTutorialSeen }
}
