/**
 * UI side of persistence (plan-phase7 S1, S2): the save store (IndexedDB, memory fallback), the
 * slot the current game writes to, the "continue" list, and Korean warnings / errors.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ContentPack } from '../content/load.ts'
import { serialize } from '../core/serialize.ts'
import type { GameState } from '../core/types.ts'
import { exportFileName, indexedDbStore, memoryStore, readSave, saveToSlot, slotForNewGame, type SaveStore, type SaveSummary, type SlotId } from '../persistence/saves.ts'

function makeStore(): SaveStore {
  try {
    if (typeof indexedDB !== 'undefined') return indexedDbStore()
  } catch {
    // Private mode or blocked storage: fall back to memory (saves last until the tab closes).
  }
  return memoryStore()
}

export function useSaves(content: ContentPack) {
  const store = useMemo(() => makeStore(), [])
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
    setMessage(warning)
    if (!warning) void refresh()
  }, [store, slot, content, refresh])

  const continueSlot = useCallback(async (s: SlotId): Promise<GameState | null> => {
    const record = await store.get(s)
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
    setMessage(null)
    return r.state
  }, [store, content])

  const removeSlot = useCallback(async (s: SlotId) => {
    await store.remove(s)
    if (slot === s) setSlot(null)
    void refresh()
  }, [store, slot, refresh])

  /** Imports a file into a slot (first empty / oldest); null and a message when it fails. */
  const importFile = useCallback(async (file: File): Promise<GameState | null> => {
    const r = readSave(await file.text(), content)
    if (!r.ok) {
      setMessage(`불러오기 실패: ${r.message}`)
      return null
    }
    const s = slotForNewGame(saves)
    setSlot(s)
    setMessage(null)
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

  return { saves, slot, message, dismiss: () => setMessage(null), claimSlot, autosave, continueSlot, removeSlot, importFile, exportGame }
}
