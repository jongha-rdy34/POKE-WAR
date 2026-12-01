import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState } from '../../core/types.ts'

/** Regional stability gauges with the SPEC thresholds (U-4). */
export function Stability({ content, game, faction }: { content: ContentPack; game: GameState; faction: Faction }) {
  const U = content.balance.unrest
  const low = content.balance.economy.stability.lowThreshold
  const regionName = (id: string) => content.regions.find(r => r.id === id)?.name ?? id
  const warn = (v: number) =>
    v < U.defectThreshold ? '거점 이탈 중' : v < U.rebelThreshold ? '반란 위험' : v < low ? '생산 −25%' : null
  const UP = content.balance.uprising
  const t = game.tension.value
  const truce = game.rebellions.some(r => (r.kind === 'uprising' || r.kind === 'great-uprising'))
  return (
    <section className="panel" aria-labelledby="stability-title">
      <p className="tension">
        <span className="gauge-label">세계 긴장도</span>
        <meter min={0} max={100} low={UP.minorThreshold} high={UP.greatThreshold} optimum={0} value={t} aria-label="세계 긴장도">{t}</meter>
        <span className="gauge-value">{Math.round(t)}</span>
        <small>{UP.minorThreshold} 소봉기 · {UP.greatThreshold} 대봉기</small>
        {truce && <span className="tag warn" role="status">봉기 중 휴전 — 진영 간 침공 금지</span>}
      </p>
      <h3 id="stability-title">안정도 <small>50 미만 생산 −25% · 30 미만 반란 · 10 미만 거점 이탈</small></h3>
      <ul className="gauges">
        {Object.entries(faction.stability).map(([region, v]) => {
          const w = warn(v)
          const rebels = game.rebellions.filter(r => r.against === faction.id && content.nodeIndex[r.nodeId]?.regionId === region).length
          return (
            <li key={region}>
              <span className="gauge-label">{regionName(region)}{region === faction.id ? '' : ' (점령지)'}</span>
              <meter min={0} max={100} low={U.rebelThreshold} high={low} optimum={100} value={v} aria-label={`${regionName(region)} 안정도`}>{v}</meter>
              <span className="gauge-value">{Math.round(v)}</span>
              {w && <span className="tag warn" role="status">{w}</span>}
              {rebels > 0 && <span className="tag rebels">반란군 {rebels}곳</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
