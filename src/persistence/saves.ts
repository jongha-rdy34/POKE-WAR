/**
 * persistence (plan-phase7 S1, S2; SPEC 성공 기준 9): save slots in IndexedDB, JSON export / import.
 * Only this module and the UI touch I/O; the core stays pure. Every load goes through `loadGame`
 * (schema migration + semantic validation), so a slot or file is never trusted as is.
 */
import type { ContentPack } from '../content/load.ts'
import { serialize, SaveError } from '../core/serialize.ts'
import { calendar } from '../core/turn.ts'
import type { GameState } from '../core/types.ts'
import { loadGame } from '../systems/save.ts'

export const SLOTS = [1, 2, 3] as const
export type SlotId = (typeof SLOTS)[number]

/** What the "continue" list shows without parsing the whole save. */
export interface SaveSummary {
  slot: SlotId
  /** ISO time of the last write. */
  savedAt: string
  region: string
  trainerId: string
  turn: number
  year: number
  month: number
  ended: boolean
}

export interface SaveRecord extends SaveSummary {
  json: string
}

/** A thin async key-value store of save records by slot (IndexedDB in the browser, memory in tests). */
export interface SaveStore {
  list(): Promise<SaveSummary[]>
  get(slot: SlotId): Promise<SaveRecord | undefined>
  put(record: SaveRecord): Promise<void>
  remove(slot: SlotId): Promise<void>
}

export function summarize(slot: SlotId, state: GameState, content: ContentPack, savedAt: Date): SaveSummary {
  const player = state.factions.find(f => f.controller === 'player') ?? state.factions[0]!
  const { year, month } = calendar(state, content.balance)
  return { slot, savedAt: savedAt.toISOString(), region: player.id, trainerId: player.trainerId, turn: state.turn, year, month, ended: state.status === 'ended' }
}

const strip = ({ json: _json, ...summary }: SaveRecord): SaveSummary => summary
const bySlot = (a: SaveSummary, b: SaveSummary) => a.slot - b.slot

/** In-memory store (tests, and a fallback when IndexedDB is unavailable). */
export function memoryStore(): SaveStore {
  const data = new Map<SlotId, SaveRecord>()
  return {
    list: async () => [...data.values()].map(strip).sort(bySlot),
    get: async slot => data.get(slot),
    put: async record => { data.set(record.slot, record) },
    remove: async slot => { data.delete(slot) },
  }
}

const DB = 'poke-war'
const STORE = 'saves'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

/** IndexedDB store: database "poke-war", object store "saves" keyed by slot. */
export function indexedDbStore(factory: IDBFactory = indexedDB, name = DB): SaveStore {
  let db: Promise<IDBDatabase> | null = null
  const open = () => (db ??= new Promise((resolve, reject) => {
    const req = factory.open(name, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'slot' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => { db = null; reject(req.error ?? new Error('IndexedDB open failed')) }
  }))
  const tx = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE)
  return {
    list: async () => ((await request((await tx('readonly')).getAll())) as SaveRecord[]).map(strip).sort(bySlot),
    get: async slot => (await request((await tx('readonly')).get(slot))) as SaveRecord | undefined,
    put: async record => { await request((await tx('readwrite')).put(record)) },
    remove: async slot => { await request((await tx('readwrite')).delete(slot)) },
  }
}

/** Writes the game to its slot (month-end autosave, S1). Returns a Korean warning on failure. */
export async function saveToSlot(store: SaveStore, slot: SlotId, state: GameState, content: ContentPack, now = new Date()): Promise<string | null> {
  try {
    await store.put({ ...summarize(slot, state, content, now), json: serialize(state) })
    return null
  } catch (e) {
    return `자동 저장에 실패했습니다 (슬롯 ${slot}). 브라우저 저장 공간을 확인하고, 필요하면 세이브를 파일로 내보내 두세요. (${e instanceof Error ? e.message : String(e)})`
  }
}

/** Slot for a new game: the first empty one, else the least recently saved. */
export function slotForNewGame(saves: readonly SaveSummary[]): SlotId {
  const empty = SLOTS.find(s => !saves.some(x => x.slot === s))
  if (empty) return empty
  return [...saves].sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.slot - b.slot)[0]!.slot
}

export type LoadResult = { ok: true; state: GameState } | { ok: false; message: string }

/** Parses and validates a save (slot or file); explains failures in Korean (S2). */
export function readSave(json: string, content: ContentPack): LoadResult {
  try {
    return { ok: true, state: loadGame(json, content) }
  } catch (e) {
    if (!(e instanceof SaveError)) throw e
    const m = e.message
    if (m.startsWith('Save file is not valid JSON')) return { ok: false, message: '세이브 파일이 아닙니다 (JSON 형식이 아님).' }
    if (m.startsWith('Unsupported save schema version')) return { ok: false, message: `지원하지 않는 세이브 버전입니다. 이 게임보다 새 버전에서 만든 세이브일 수 있습니다. (${m})` }
    if (m.startsWith('Corrupted save')) return { ok: false, message: `세이브 파일이 손상되었거나 형식이 맞지 않습니다.\n${m}` }
    return { ok: false, message: `세이브가 지금의 게임 데이터와 맞지 않습니다.\n${m}` }
  }
}

/** File name for an exported save, e.g. poke-war-kanto-y2m3.json. */
export function exportFileName(state: GameState, content: ContentPack): string {
  const player = state.factions.find(f => f.controller === 'player') ?? state.factions[0]!
  const { year, month } = calendar(state, content.balance)
  return `poke-war-${player.id}-y${year}m${month}.json`
}
