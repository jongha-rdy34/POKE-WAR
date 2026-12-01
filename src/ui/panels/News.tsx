import type { ContentPack } from '../../content/load.ts'
import type { GameState } from '../../core/types.ts'
import { newsItems } from '../news.ts'

/** 소식지 (C4): recent news by month; own news highlighted. */
export function News({ content, game }: { content: ContentPack; game: GameState }) {
  const items = newsItems(game, content)
  return (
    <section className="panel news" aria-labelledby="news-title">
      <h3 id="news-title">소식지 <small>최근 3개월</small></h3>
      {items.length === 0 ? <p>아직 소식이 없습니다.</p> : (
        <ul>
          {items.slice(0, 30).map((n, i) => (
            <li key={i} className={n.mine ? 'mine' : ''}><small>{n.turn + 1}턴</small> {n.text}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
