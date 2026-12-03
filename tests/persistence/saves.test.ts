import { describe, expect, it } from 'vitest'
import { playAiTurn } from '../../src/ai/index.ts'
import { serialize } from '../../src/core/serialize.ts'
import { exportFileName, indexedDbStore, memoryStore, OpenError, readSave, saveTextProblem, saveToSlot, slotForNewGame, summarize, withFallback, type SaveStore } from '../../src/persistence/saves.ts'
import { advanceMonth, newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const game = () => newGame({ seed: 7, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)

describe('persistence: slots (S1)', () => {
  it('autosave writes a slot; the list shows summaries; reading it back gives the same game', async () => {
    const store = memoryStore()
    let s = game()
    for (let i = 0; i < 3; i++) s = advanceMonth(playAiTurn(s, pack), pack)
    expect(await saveToSlot(store, 2, s, pack, new Date('2026-12-02T00:00:00Z'))).toBeNull()
    expect(await store.list()).toEqual([summarize(2, s, pack, new Date('2026-12-02T00:00:00Z'))])
    expect((await store.list())[0]).toMatchObject({ slot: 2, region: 'kanto', trainerId: 'red', turn: 3, year: 1, month: 4, ended: false })
    const back = readSave((await store.get(2))!.json, pack)
    expect(back).toEqual({ ok: true, state: s })
    await store.remove(2)
    expect(await store.list()).toEqual([])
  })

  it('a failing store gives a Korean warning instead of throwing', async () => {
    const broken: SaveStore = { ...memoryStore(), put: async () => { throw new Error('QuotaExceededError') } }
    expect(await saveToSlot(broken, 1, game(), pack)).toMatch(/자동 저장에 실패했습니다 \(슬롯 1\).*QuotaExceededError/)
  })

  it('a new game takes the first empty slot, else the least recently saved one', () => {
    const at = (slot: 1 | 2 | 3, savedAt: string) => ({ ...summarize(slot, game(), pack, new Date(savedAt)) })
    expect(slotForNewGame([])).toBe(1)
    expect(slotForNewGame([at(1, '2026-01-01T00:00:00Z'), at(3, '2026-01-02T00:00:00Z')])).toBe(2)
    expect(slotForNewGame([at(1, '2026-01-03T00:00:00Z'), at(2, '2026-01-01T00:00:00Z'), at(3, '2026-01-02T00:00:00Z')])).toBe(2)
  })
})

describe('persistence: import errors in Korean (S2)', () => {
  it('not JSON / unsupported version / corrupted / content mismatch', () => {
    expect(readSave('hello', pack)).toEqual({ ok: false, message: expect.stringMatching(/JSON 형식이 아님/) })
    const raw = JSON.parse(serialize(game()))
    expect(readSave(JSON.stringify({ ...raw, schemaVersion: 999 }), pack)).toMatchObject({ ok: false, message: expect.stringMatching(/지원하지 않는 세이브 버전/) })
    expect(readSave(JSON.stringify({ ...raw, turn: -5 }), pack)).toMatchObject({ ok: false, message: expect.stringMatching(/손상/) })
    raw.factions[0].trainerId = 'nobody'
    expect(readSave(JSON.stringify(raw), pack)).toMatchObject({ ok: false, message: expect.stringMatching(/게임 데이터와 맞지 않습니다[\s\S]*unknown trainer/) })
  })

  it('export file name carries region and in-game date', () => {
    expect(exportFileName(game(), pack)).toBe('poke-war-kanto-y1m1.json')
  })
})

/** Minimal IndexedDB stand-in: requests succeed on a microtask; the transaction then completes or aborts. */
function fakeIdb(opts: { failOpen?: boolean; abortWrites?: boolean } = {}): IDBFactory {
  const data = new Map<unknown, unknown>()
  const later = (fn: () => void) => queueMicrotask(fn)
  const req = <T>(value: () => T) => {
    const r: Record<string, unknown> = {}
    later(() => { r.result = value(); (r.onsuccess as (() => void) | undefined)?.() })
    return r as unknown as IDBRequest<T>
  }
  const db = {
    objectStoreNames: { contains: () => true },
    transaction: (_name: string, mode: IDBTransactionMode) => {
      const t: Record<string, unknown> = { error: null }
      const finish = () => later(() => later(() => {
        if (mode === 'readwrite' && opts.abortWrites) { t.error = new Error('QuotaExceededError'); (t.onabort as (() => void) | undefined)?.() }
        else (t.oncomplete as (() => void) | undefined)?.()
      }))
      const store = {
        transaction: t,
        getAll: () => req(() => [...data.values()]),
        get: (k: unknown) => req(() => data.get(k)),
        put: (v: { slot: number }) => { finish(); return req(() => { if (!opts.abortWrites) data.set(v.slot, v); return v.slot }) },
        delete: (k: unknown) => { finish(); return req(() => { data.delete(k); return undefined }) },
      }
      return { objectStore: () => store }
    },
  }
  return {
    open: () => {
      const r: Record<string, unknown> = {}
      later(() => {
        if (opts.failOpen) { r.error = new Error('SecurityError'); (r.onerror as (() => void) | undefined)?.() }
        else { r.result = db; (r.onsuccess as (() => void) | undefined)?.() }
      })
      return r as unknown as IDBOpenDBRequest
    },
  } as unknown as IDBFactory
}

describe('Codex review #4: IndexedDB writes, fallback, import limits', () => {
  it('a write reports success only after the transaction completes; an abort is a failure', async () => {
    const ok = indexedDbStore(fakeIdb())
    expect(await saveToSlot(ok, 1, game(), pack)).toBeNull()
    expect((await ok.list()).map(s => s.slot)).toEqual([1])
    const aborting = indexedDbStore(fakeIdb({ abortWrites: true }))
    expect(await saveToSlot(aborting, 1, game(), pack)).toMatch(/자동 저장에 실패했습니다.*QuotaExceededError/)
  })

  it('an IndexedDB that cannot be opened switches to memory once and keeps working', async () => {
    let fallbacks = 0
    const store = withFallback(indexedDbStore(fakeIdb({ failOpen: true })), memoryStore(), () => fallbacks++, e => e instanceof OpenError)
    expect(await store.list()).toEqual([])
    expect(await saveToSlot(store, 2, game(), pack)).toBeNull()
    expect((await store.list()).map(s => s.slot)).toEqual([2])
    expect(fallbacks).toBe(1)
    // A failure other than opening is passed on, not hidden by a switch.
    const broken: SaveStore = { ...memoryStore(), list: async () => { throw new Error('read failed') } }
    await expect(withFallback(broken, memoryStore(), () => fallbacks++, e => e instanceof OpenError).list()).rejects.toThrow('read failed')
    expect(fallbacks).toBe(1)
  })

  it('import: size and nesting limits are checked before parsing (strings do not count)', () => {
    expect(saveTextProblem('x'.repeat(11), { maxBytes: 10, maxDepth: 5 })).toMatch(/너무 큽니다/)
    expect(saveTextProblem('[[[[[[1]]]]]]', { maxBytes: 100, maxDepth: 5 })).toMatch(/너무 깊습니다/)
    expect(saveTextProblem('{"a":"[[[[[[[[[[\\"]]]]"}', { maxBytes: 100, maxDepth: 2 })).toBeNull()
    expect(readSave('['.repeat(100) + ']'.repeat(100), pack)).toMatchObject({ ok: false, message: expect.stringMatching(/너무 깊습니다/) })
    expect(saveTextProblem(serialize(game()))).toBeNull()
  })
})
