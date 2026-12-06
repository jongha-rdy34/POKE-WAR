import type { ContentPack } from '../../content/load.ts'
import type { GameState } from '../../core/types.ts'

/** Result panel (C3) once the game has ended. */
export function GameOver({ content, game, onStory }: { content: ContentPack; game: GameState; onStory?: () => void }) {
  if (game.status !== 'ended' || !game.result) return null
  const r = game.result
  const me = game.factions.find(f => f.controller === 'player')!
  const region = (id: string | null) => (id ? content.regions.find(x => x.id === id)?.name ?? id : '-')
  const won = r.winner === me.id
  const why = r.reason === 'conquest' ? '정복 승리' : r.reason === 'score' ? '기한 종료 · 점수' : '수도를 되찾지 못함'
  return (
    <section className="panel game-over" aria-labelledby="over-title" role="status">
      <h2 id="over-title">{won ? '승리!' : '패배'} <small>{why}{r.winner ? ` · 1위 ${region(r.winner)}` : ''}</small></h2>
      <table className="buildings">
        <thead><tr><th scope="col">진영</th><th scope="col">점수</th><th scope="col">거점</th><th scope="col">도감</th></tr></thead>
        <tbody>
          {Object.entries(r.scores).sort((a, b) => b[1] - a[1]).map(([id, score]) => (
            <tr key={id}><th scope="row">{region(id)}{id === me.id ? ' (나)' : ''}</th><td>{score}</td><td>{game.nodes.filter(n => n.owner === id).length}</td><td>{game.factions.find(f => f.id === id)?.dex.length ?? 0}</td></tr>
          ))}
        </tbody>
      </table>
      <p><small>점수 = 거점×10 + 도감(잡은 적 있는 종) + 배지×5 + 평균 안정도</small></p>
      {onStory && <p><button type="button" className="primary" onClick={onStory}>경위 보기</button> <small>주요 사건, 레벨 추이, 점수 내역, 결정적 전투 다시보기</small></p>}
    </section>
  )
}
