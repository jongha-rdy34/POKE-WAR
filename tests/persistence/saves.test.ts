import { describe, expect, it } from 'vitest'
import { playAiTurn } from '../../src/ai/index.ts'
import { serialize } from '../../src/core/serialize.ts'
import { exportFileName, memoryStore, readSave, saveToSlot, slotForNewGame, summarize, type SaveStore } from '../../src/persistence/saves.ts'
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
