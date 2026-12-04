/**
 * UI side of persistence (plan-phase7 S1, S2): the save store (IndexedDB, memory fallback), the
 * slot the current game writes to, the "continue" list, and Korean warnings / errors.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ContentPack } from '../content/load.ts'
import { serialize } from '../core/serialize.ts'
import type { GameState } from '../core/types.ts'
import { exportFileName, indexedDbStore, memoryStore, OpenError, readSave, SAVE_LIMITS, saveToSlot, slotForNewGame, withFallback, type SaveStore, type SaveSummary, type SlotId } from '../persistence/saves.ts'

const REPAIRED = '세이브를 고쳐서 불러왔습니다: '
/** Shown when saves can only live in memory (Codex review #4-3). */

export const MEMORY_ONLY = '브라우저 저장소를 쓸 수 없어 이 탭이 열려 있는 동안만 저장됩니다. 세이브를 파일로 내보내 두세요.'

function makeStore(onFallback: () => void): SaveStore {
  try {
    if (typeof indexedDB !== 'undefined') return withFallback(indexedDbStore(), memoryStore(), onFallback, e => e instanceof OpenError)
  } catch {
    // indexedDB access itself throws (blocked storage): memory from the start.
  }
  onFallback()
  return memoryStore()
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function useSaves(content: ContentPack) {
  const [memoryOnly, setMemoryOnly] = useState(false)
  const store = useMemo(() => makeStore(() => setMemoryOnly(true)), [])
  const [saves, setSaves] = useState<SaveSummary[]>([])
  const [slot, setSlot] = useState<SlotId | null>(null)
  /** Autosave failure or import error, shown until dismissed or the next success. */
  const [message, setMessage] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setSaves(await store.list())
    } catch (e) {
      setMessage(`저장된 게임 목록을 읽지 못했습니다. (${e instanceof Error ? e.message : String(e)})`)
    }
  }, [store])
  useEffect(() => {
    let alive = true
    store.list().then(list => { if (alive) setSaves(list) }, (e: unknown) => {
      if (alive) setMessage(`저장된 게임 목록을 읽지 못했습니다. (${e instanceof Error ? e.message : String(e)})`)
    })
    return () => { alive = false }
  }, [store])

  /** A new game takes the first empty slot (or the oldest one). */
  const claimSlot = useCallback((): SlotId => {
    const s = slotForNewGame(saves)
    setSlot(s)
    return s
  }, [saves])

  const autosave = useCallback(async (game: GameState, to: SlotId | null = slot) => {
    if (to === null) return
    const warning = await saveToSlot(store, to, game, content)
    // Codex #7-2: a successful save does not wipe a load notice (the repair list); only a failure replaces it.
    if (warning) setMessage(warning)
    else setMessage(m => (m?.startsWith(REPAIRED) ? m : null))
    if (!warning) void refresh()
  }, [store, slot, content, refresh])

  const continueSlot = useCallback(async (s: SlotId): Promise<GameState | null> => {
    let record
    try {
      record = await store.get(s)
    } catch (e) {
      setMessage(`슬롯 ${s}을(를) 읽지 못했습니다. (${why(e)})`)
      return null
    }
    if (!record) {
      setMessage(`슬롯 ${s}에 저장된 게임이 없습니다.`)
      return null
    }
    const r = readSave(record.json, content)
    if (!r.ok) {
      setMessage(`슬롯 ${s}을(를) 불러오지 못했습니다. ${r.message}`)
      return null
    }
    setSlot(s)
    setMessage(r.repaired.length ? `${REPAIRED}${r.repaired.join(' · ')}` : null)
    return r.state
  }, [store, content])

  const removeSlot = useCallback(async (s: SlotId) => {
    try {
      await store.remove(s)
    } catch (e) {
      setMessage(`슬롯 ${s}을(를) 지우지 못했습니다. (${why(e)})`)
      return
    }
    if (slot === s) setSlot(null)
    void refresh()
  }, [store, slot, refresh])

  /** Imports a file into a slot (first empty / oldest); null and a message when it fails. */
  const importFile = useCallback(async (file: File): Promise<GameState | null> => {
    // Size first: a huge file is refused before it is read (Codex review #4-4).
    if (file.size > SAVE_LIMITS.maxBytes) {
      setMessage(`불러오기 실패: 세이브 파일이 너무 큽니다 (${(file.size / 1024 / 1024).toFixed(1)}MB, 최대 ${SAVE_LIMITS.maxBytes / 1024 / 1024}MB).`)
      return null
    }
    let text: string
    try {
      text = await file.text()
    } catch (e) {
      setMessage(`불러오기 실패: 파일을 읽지 못했습니다. (${why(e)})`)
      return null
    }
    const r = readSave(text, content)
    if (!r.ok) {
      setMessage(`불러오기 실패: ${r.message}`)
      return null
    }
    const s = slotForNewGame(saves)
    setSlot(s)
    setMessage(r.repaired.length ? `${REPAIRED}${r.repaired.join(' · ')}` : null)
    await autosave(r.state, s)
    return r.state
  }, [content, saves, autosave])

  const exportGame = useCallback((game: GameState) => {
    const url = URL.createObjectURL(new Blob([serialize(game)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = exportFileName(game, content)
    document.body.append(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }, [content])

  return { saves, slot, message, memoryOnly, dismiss: () => setMessage(null), claimSlot, autosave, continueSlot, removeSlot, importFile, exportGame }
}
