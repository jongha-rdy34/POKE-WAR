/** Faction colours on the map and in cards (each also has a text label: colour is never the only cue). */
import type { ContentPack } from '../../content/load.ts'

export const FACTION_COLOR: Record<string, string> = {
  kanto: '#d1495b',
  johto: '#d99a1e',
  hoenn: '#2a8f84',
  sinnoh: '#6a5acd',
}

export function factionLabel(owner: string | null, content: ContentPack): string {
  if (!owner) return '주인 없음'
  return `${content.regions.find(r => r.id === owner)?.name ?? owner} 소유`
}
