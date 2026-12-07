import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { bgmFor, situationFor, type Situation } from '../../src/ui/audio-tracks.ts'
import audioMap from '../../content/audio-map.json'
import { newGame } from '../../src/systems/index.ts'
import { parseSound } from '../../src/ui/settings.ts'
import sources from '../../content/assets-sources.json'
import { existsSync, statSync } from 'node:fs'

const pack = parseContentPack(readContentDir('content'))

describe('playtest-8 S1: battle music by situation', () => {
  const S = (kind: Situation['kind'], region: string | null, legends: Situation['legends'] = []): Situation => ({ kind, region, legends })
  it('situations map to their tracks, falling back region track → region theme → common', () => {
    expect(bgmFor(S('gym', 'kanto'))).toBe('bw2-kanto-gym-leader')
    expect(bgmFor(S('eliteFour', 'johto'))).toBe('spl-elite4')
    expect(bgmFor(S('champion', 'hoenn'))).toBe('oras-trainer') // no Hoenn champion track yet → Hoenn theme
    expect(bgmFor(S('war', 'johto'))).toBe('hgss-johto-trainer') // the opponent region
    expect(bgmFor(S('wild', 'kanto'))).toBe('hgss-kanto-trainer')
    expect(bgmFor(S('wild', null))).toBe('bw-trainer')
    expect(bgmFor(S('boss', 'kanto'))).toBe('xd-miror-b')
  })
  it('a legend on the field: super legends first, then the opponent; gyms change only for an opponent legend', () => {
    expect(bgmFor(S('war', 'johto', [{ species: 'pikachu', theirs: true }, { species: 'lugia', theirs: false }]))).toBe('dpp-rival')
    expect(bgmFor(S('gym', 'kanto', [{ species: 'mewtwo', theirs: false }]))).toBe('bw2-kanto-gym-leader')
    expect(bgmFor(S('gym', 'kanto', [{ species: 'mewtwo', theirs: true }]))).toBe('dpp-rival')
  })
  it('invading a garrison is wild music of the node region; a stationed enemy squad is that faction', () => {
    const g = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
    const me = g.factions.find(f => f.controller === 'player')!
    const purpose = { kind: 'invasion' as const, squadId: me.squads[0]!.id, target: 'violet-city' }
    expect(situationFor(purpose, g, pack)).toMatchObject({ kind: 'wild', region: 'johto' })
    const johto = g.factions.find(f => f.id === 'johto')!
    const withSquad = { ...g, nodes: g.nodes.map(n => (n.id === 'violet-city' ? { ...n, owner: 'johto' } : n)), factions: g.factions.map(f => (f.id === 'johto' ? { ...f, squads: [{ ...johto.squads[0]!, nodeId: 'violet-city' }] } : f)) }
    expect(situationFor(purpose, withSquad, pack)).toMatchObject({ kind: 'war', region: 'johto' })
  })
  it('every mapped track is bundled', () => {
    const bundled = new Set(Object.keys((sources.audio as { bgm: Record<string, unknown> }).bgm))
    const ids = [...Object.values(audioMap.regions).flatMap(r => Object.values(r)), ...Object.values(audioMap.legends), ...Object.values(audioMap.common)].filter((x): x is string => typeof x === 'string')
    for (const id of ids) expect(bundled.has(id), id).toBe(true)
  })
})

describe('playtest-7 C5: bundled audio', () => {
  it('every track and every legend with a signature move has a bundled MP3 with its Showdown source', () => {
    const a = sources.audio as { bgm: Record<string, { file: string; source: string }>; cries: Record<string, { file: string; source: string }> }
    for (const [id, e] of Object.entries(a.bgm)) {
      expect(existsSync(`public/${e.file}`), id).toBe(true)
      expect(e.source).toMatch(/^https:\/\/play\.pokemonshowdown\.com\/audio\/[a-z0-9-]+\.mp3$/)
      expect(statSync(`public/${e.file}`).size).toBeLessThan(2_200_000)
    }
    for (const legend of Object.keys(pack.legendMoves ?? {})) expect(a.cries[legend], legend).toBeDefined()
    for (const e of Object.values(a.cries)) {
      expect(existsSync(`public/${e.file}`)).toBe(true)
      expect(e.source).toMatch(/^https:\/\/play\.pokemonshowdown\.com\/audio\/cries\/[a-z0-9]+\.mp3$/)
    }
  })
})

describe('sound settings', () => {
  it('parses saved values and falls back to on at the default volume', () => {
    expect(parseSound('off:0.3', 0.5)).toEqual({ on: false, volume: 0.3 })
    expect(parseSound('on:1', 0.5)).toEqual({ on: true, volume: 1 })
    expect(parseSound(null, 0.5)).toEqual({ on: true, volume: 0.5 })
    expect(parseSound('garbage', 0.7)).toEqual({ on: true, volume: 0.7 })
  })
})

describe('audio player (autoplay policy, one track, settings)', () => {
  class FakeAudio {
    static made: FakeAudio[] = []
    paused = true; loop = false; volume = 1
    src: string
    constructor(src: string) { this.src = src; FakeAudio.made.push(this) }
    play() { this.paused = false; return Promise.resolve() }
    pause() { this.paused = true }
  }
  const listeners: Record<string, () => void> = {}
  const fakeWindow = { addEventListener: (t: string, f: () => void) => { listeners[t] = f } } as unknown as Window
  beforeEach(() => { vi.resetModules(); FakeAudio.made = []; vi.stubGlobal('Audio', FakeAudio) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('waits for a gesture, keeps one track, follows on/off and volume', async () => {
    const a = await import('../../src/ui/audio.ts')
    a.unlockOnGesture(fakeWindow)
    a.playBgm('spl-elite4')
    expect(FakeAudio.made).toHaveLength(0) // no gesture yet
    listeners.pointerdown!()
    expect(a.audioState()).toMatchObject({ bgm: 'spl-elite4', bgmPlaying: true })
    a.playBgm('spl-elite4')
    expect(FakeAudio.made).toHaveLength(1) // same track keeps playing
    a.setAudioSettings({ bgmOn: true, bgmVolume: 0.2, sfxOn: true, sfxVolume: 0.7 })
    expect(FakeAudio.made[0]!.volume).toBe(0.2)
    a.setAudioSettings({ bgmOn: false, bgmVolume: 0.2, sfxOn: true, sfxVolume: 0.7 })
    expect(a.audioState().bgmPlaying).toBe(false)
    a.setAudioSettings({ bgmOn: true, bgmVolume: 0.2, sfxOn: false, sfxVolume: 0.7 })
    expect(a.audioState().bgmPlaying).toBe(true)
    a.playCry('mewtwo')
    expect(FakeAudio.made).toHaveLength(1) // effects off
    a.setAudioSettings({ bgmOn: true, bgmVolume: 0.2, sfxOn: true, sfxVolume: 0.7 })
    a.playCry('mewtwo'); a.playCry('lugia')
    expect(FakeAudio.made.filter(x => x.src.includes('cries')).map(x => x.paused)).toEqual([true, false]) // one cry at a time
    a.playCry('pikachu')
    expect(FakeAudio.made).toHaveLength(3) // no cry file → nothing
    a.playBgm(null)
    expect(a.audioState()).toMatchObject({ bgm: null, bgmPlaying: false })
  })
})

describe('playtest-8 S3: the multi-squad defence rule is written down', () => {
  it('help and scouting say every squad on a node defends, best levels first, up to the war cap', async () => {
    const { defenceRule, tutorialPages } = await import('../../src/ui/modals/Tutorial.tsx')
    expect(defenceRule(pack)).toBe(`한 거점에 부대가 여럿이면 모든 부대를 합쳐 레벨이 높은 순서로 최대 ${pack.balance.battle.grids.war!.maxUnits}마리가 방어합니다.`)
    expect(tutorialPages(pack).find(p => p.title === '포켓몬·부대')!.text).toContain(defenceRule(pack))
  })
})
