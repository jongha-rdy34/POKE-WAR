/**
 * Original images (SPEC-delta-playtest2 IP, SPEC-delta-playtest3 D6): bundled under public/assets/
 * and served from this app's own origin. content/assets-sources.json records each file and where it
 * came from; an entry without a file (or a failed load) falls back to the self-drawn emblem / SVG map.
 */
import sources from '../../content/assets-sources.json'
import type { PokemonType } from '../content/schema.ts'

type Entry = { file?: string | null }
const trainers = sources.trainers as Record<string, Entry>
const maps = sources.regionMaps as Record<string, Entry>
const types = sources.types as Record<string, Entry>
const legends = sources.legends as Record<string, Entry & { region: string }>
const art = sources.art as Record<string, Entry>
const url = (e: Entry | undefined) => (e?.file ? `${import.meta.env.BASE_URL}${e.file}` : null)

/** Image URL for a trainer, leader, elite four member or champion by display name, or null. */
export const trainerImage = (name: string): string | null => url(trainers[name])
/** Background image URL of a region map, or null. */
export const regionMapImage = (region: string): string | null => url(maps[region])
/** Official type icon (PokeAPI sprites, Sword/Shield style), or null. */
export const typeIcon = (type: PokemonType): string | null => url(types[type])
/** Animated super-legend sprites of a region for the title region cards (playtest-5 T2). */
export const regionLegends = (region: string): { species: string; url: string }[] =>
  Object.entries(legends).filter(([, e]) => e.region === region && e.file).map(([species, e]) => ({ species, url: url(e)! }))
/** Official artwork of a super legend for its cut-in (phase 12 L1), or null (the battle sprite is used). */
export const artImage = (species: string): string | null => url(art[species])
