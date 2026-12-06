/**
 * playtest-7 C5: battle music and legend cries (browser only).
 *  - nothing plays before the first user gesture (browser autoplay policy): `unlock` waits for it
 *  - BGM loops while a battle screen is up and stops when it closes; one track at a time
 *  - cries: one at a time (a new one cuts the last, so 4× does not pile them up); skipping stops it
 *  - volumes and on/off come from Settings, separately for BGM and sound effects
 * Files are bundled under public/assets/audio (content/assets-sources.json records where they came from).
 */
import sources from '../../content/assets-sources.json'
import type { BgmId } from './audio-tracks.ts'

export interface AudioSettings { bgmOn: boolean; bgmVolume: number; sfxOn: boolean; sfxVolume: number }

type Entry = { file: string }
const BGM = sources.audio.bgm as Record<string, Entry>
const CRIES = sources.audio.cries as Record<string, Entry>
const url = (e: Entry) => `${import.meta.env.BASE_URL}${e.file}`

let settings: AudioSettings = { bgmOn: true, bgmVolume: 0.5, sfxOn: true, sfxVolume: 0.7 }
let unlocked = false
let wanted: BgmId | null = null
let bgm: { id: BgmId; el: HTMLAudioElement } | null = null
let cry: HTMLAudioElement | null = null

const quiet = (p: Promise<void> | undefined) => { p?.catch(() => { /* blocked or interrupted: stay silent */ }) }

function sync() {
  if (!wanted || !settings.bgmOn || !unlocked || typeof Audio === 'undefined') {
    bgm?.el.pause()
    if (!wanted && bgm) bgm = null
    return
  }
  if (bgm?.id !== wanted) {
    bgm?.el.pause()
    const entry = BGM[wanted]
    if (!entry) { bgm = null; return }
    const el = new Audio(url(entry))
    el.loop = true
    bgm = { id: wanted, el }
  }
  bgm.el.volume = settings.bgmVolume
  if (bgm.el.paused) quiet(bgm.el.play())
}

/** Starts listening for the first gesture; music asked for before it starts then. */
export function unlockOnGesture(target: Window = window) {
  const go = () => { unlocked = true; sync() }
  target.addEventListener('pointerdown', go, { once: true, capture: true })
  target.addEventListener('keydown', go, { once: true, capture: true })
}

export function setAudioSettings(next: AudioSettings) {
  settings = next
  if (cry) { cry.volume = next.sfxVolume; if (!next.sfxOn) stopCry() }
  sync()
}

/** The track for the screen now (null: none). Same id keeps playing without restarting. */
export function playBgm(id: BgmId | null) {
  wanted = id
  sync()
}

export function hasCry(species: string): boolean { return !!CRIES[species] }

export function playCry(species: string) {
  const entry = CRIES[species]
  if (!entry || !settings.sfxOn || !unlocked || typeof Audio === 'undefined') return
  stopCry()
  cry = new Audio(url(entry))
  cry.volume = settings.sfxVolume
  quiet(cry.play())
}

export function stopCry() {
  cry?.pause()
  cry = null
}

/** For tests: what is playing. */
export function audioState() { return { unlocked, wanted, bgm: bgm?.id ?? null, bgmPlaying: !!bgm && !bgm.el.paused } }
