/**
 * Original images allowed by SPEC-delta-playtest2 IP (trainers, leaders, region maps). Every URL
 * comes from content/assets-sources.json with its source; null (not approved yet) or a failed load
 * falls back to the self-drawn emblem / SVG map.
 */
import sources from '../../content/assets-sources.json'

type Entry = { url: string | null }
const trainers = sources.trainers as Record<string, Entry>
const maps = sources.regionMaps as Record<string, Entry>

/** Image URL for a trainer, leader, elite four member or champion by display name, or null. */
export const trainerImage = (name: string): string | null => trainers[name]?.url ?? null
/** Background image URL of a region map, or null. */
export const regionMapImage = (region: string): string | null => maps[region]?.url ?? null
