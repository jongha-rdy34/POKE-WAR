/** World tension and my regional stability laid over the map (plan-phase7 M3, U7). */
import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState } from '../../core/types.ts'

export function MapOverlay({ content, game, faction }: { content: ContentPack; game: GameState; faction: Faction }) {
  const U = content.balance.unrest
  const UP = content.balance.uprising
  const t = game.tension.value
  const truce = game.rebellions.some(r => r.kind === 'uprising' || r.kind === 'great-uprising')
  const regionName = (id: string) => content.regions.find(r => r.id === id)?.name ?? id
  const warn = (v: number) => (v < U.defectThreshold ? '이탈' : v < U.rebelThreshold ? '반란' : v < content.balance.economy.stability.lowThreshold ? '생산↓' : null)
  return (
    <div className="map-overlay">
      <div className="overlay-card tension">
        <span className="label">세계 긴장도</span>
        <meter min={0} max={100} low={UP.minorThreshold} high={UP.greatThreshold} optimum={0} value={t} aria-label={`세계 긴장도 ${Math.round(t)} (소봉기 ${UP.minorThreshold}, 대봉기 ${UP.greatThreshold})`} />
        <b>{Math.round(t)}</b>
        {truce && <span className="tag warn" role="status">휴전</span>}
      </div>
      <div className="overlay-card stability" aria-label="내 안정도">
        {Object.entries(faction.stability).map(([region, v]) => {
          const w = warn(v)
          return (
            <span key={region} className={`stab${w ? ' low' : ''}`} title={`${regionName(region)} 안정도 ${Math.round(v)}`}>
              {regionName(region)} <b>{Math.round(v)}</b>{w && <em> {w}</em>}
            </span>
          )
        })}
      </div>
    </div>
  )
}
