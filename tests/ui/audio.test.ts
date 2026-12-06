import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { bgmFor } from '../../src/ui/audio-tracks.ts'
import { parseSound } from '../../src/ui/settings.ts'
import type { BattleLog } from '../../src/systems/battle/types.ts'
import sources from '../../content/assets-sources.json'
import { existsSync, statSync } from 'node:fs'

const pack = parseContentPack(readContentDir('content'))
const log = (...species: string[]) => ({ units: species.map(s => ({ species: s })) }) as unknown as BattleLog

describe('playtest-7 C5: battle music mapping', () => {
  it('situations map to their tracks', () => {
    expect(bgmFor({ kind: 'gym', gymId: 'g', squadId: 's' }, [log('pikachu')], pack)).toBe('bw2-kanto-gym-leader')
    expect(bgmFor({ kind: 'league', opponent: 0, squadId: 's' }, [log('pikachu')], pack)).toBe('spl-elite4')
    expect(bgmFor({ kind: 'league', opponent: 'champion', squadId: 's' }, [log('mewtwo')], pack)).toBe('bw-rival')
    expect(bgmFor({ kind: 'boss', bossId: 'b', squadId: 's' }, [log('pikachu')], pack)).toBe('xd-miror-b')
    expect(bgmFor({ kind: 'invasion', squadId: 's', target: 't' }, [log('pikachu', 'lugia')], pack, 'kanto')).toBe('dpp-rival')
    expect(bgmFor({ kind: 'invasion', squadId: 's', target: 't' }, [log('pikachu')], pack, 'kanto')).toBe('hgss-kanto-trainer')
    expect(bgmFor({ kind: 'invasion', squadId: 's', target: 't' }, [log('pikachu')], pack, 'johto')).toBe('hgss-johto-trainer')
    expect(bgmFor({ kind: 'mock' }, [log('pikachu')], pack, null)).toBe('oras-trainer')
  })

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
