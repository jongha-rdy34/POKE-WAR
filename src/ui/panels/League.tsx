import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState, LeagueOpponent } from '../../core/types.ts'
import { gymTeam } from '../../systems/league/teams.ts'
import { validateGym, validateLeague } from '../../systems/league/challenge.ts'
import { Reason } from '../components/Reason.tsx'
import { TYPE_KO } from '../labels.ts'
import type { BattlePurpose } from '../store.ts'


interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onChallenge: (purpose: BattlePurpose) => void
}

/** Gym list with availability reasons and league progress (L5). */
export function League({ content, game, faction, onChallenge }: Props) {
  const league = content.leagues[faction.id]
  if (!league) return null
  // A placeholder deploy so availability ignores the team (the pre-battle screen checks it).
  const probe = faction.pokemon[0] ? [{ pokemonId: faction.pokemon[0].id, role: 'assault' as const, cell: { x: 0, y: 0 } }] : []
  const squads = faction.squads.filter(q => !q.voyage)
  /** playtest-2 L: each member (then the champion) is its own challenge, by any squad, anywhere. */
  const opponents: { o: LeagueOpponent; name: string; beaten: boolean }[] = [
    ...league.eliteFour.map((m, i) => ({ o: i as LeagueOpponent, name: `사천왕 ${m.name}`, beaten: faction.league.eliteFourBeaten.includes(i) })),
    { o: 'champion', name: `챔피언 ${league.champions[faction.trainerId]?.name ?? ''}`, beaten: faction.league.champion },
  ]
  return (
    <section className="panel" aria-labelledby="league-title">
      <h3 id="league-title">
        리그 <small>배지 {faction.badges}/8 · 사천왕 {faction.league.eliteFourCleared ? '통과' : `${faction.league.eliteFourBeaten.length}/${league.eliteFour.length}`} · {faction.league.champion ? '챔피언' : '챔피언 아님'}</small>
      </h3>
      <table className="buildings">
        <thead><tr><th scope="col">체육관</th><th scope="col">관장</th><th scope="col">엔트리(현재 단계)</th><th scope="col" /></tr></thead>
        <tbody>
          {league.gyms.map(g => {
            const team = gymTeam(g, faction.badges, faction.trainerId, content.balance)
            // R4: squads standing on the gym node challenge it (each once a month).
            const here = faction.squads.filter(q => q.nodeId === g.nodeId && !q.voyage)
            const tries = here.map(q => ({ q, reason: validateGym(game, { type: 'challenge-gym', faction: faction.id, gymId: g.id, squadId: q.id, tactic: 'aggressive', units: probe.filter(u => q.pokemonIds.includes(u.pokemonId)) }, content) }))
            const reason = here.length ? (tries.find(t => t.reason === null) ? null : tries[0]!.reason) : '부대가 체육관 거점에 있어야 합니다'
            const beaten = faction.league.gymsBeaten.includes(g.id)
            return (
              <tr key={g.id}>
                <th scope="row">{content.nodeIndex[g.nodeId]?.node.name}</th>
                <td>{team.leader} <small>({TYPE_KO[team.type]})</small></td>
                <td><small>{team.members.map(m => `${content.species[m.species]?.name.ko} Lv${m.level}`).join(', ')}</small></td>
                <td>
                  {beaten ? <span className="tag capital">배지</span> : (
                    <>
                      {tries.map(({ q, reason: r }, k) => (
                        <button key={q.id} type="button" className="small" disabled={r !== null}
                          aria-label={`${content.nodeIndex[g.nodeId]?.node.name ?? g.id} 체육관 도전 (부대 ${k + 1})`} onClick={() => onChallenge({ kind: 'gym', gymId: g.id, squadId: q.id })}>도전{here.length > 1 ? ` ${k + 1}` : ''}</button>
                      ))}
                      <Reason id={`why-gym-${g.id}`} reason={reason} />
                    </>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <table className="buildings" aria-label="사천왕과 챔피언">
        <thead><tr><th scope="col">상대</th><th scope="col">상태</th><th scope="col" /></tr></thead>
        <tbody>
          {opponents.map(({ o, name, beaten }) => {
            const key = String(o)
            const tries = squads.map(q => ({ q, reason: validateLeague(game, { type: 'challenge-league', faction: faction.id, opponent: o, squadId: q.id, tactic: 'aggressive', units: q.pokemonIds.slice(0, 1).map(id => ({ pokemonId: id, role: 'assault' as const, cell: { x: 0, y: 0 } })) }, content) }))
            const reason = squads.length ? (tries.find(t => t.reason === null) ? null : tries[0]!.reason) : '부대가 있어야 도전할 수 있습니다'
            return (
              <tr key={key}>
                <th scope="row">{name}</th>
                <td>{beaten ? <span className="tag capital">격파</span> : <small>미격파</small>}</td>
                <td>
                  {!beaten && (
                    <>
                      {tries.map(({ q, reason: r }) => (
                        <button key={q.id} type="button" className="small" disabled={r !== null}
                          aria-label={`${name} 도전 (${faction.squads.indexOf(q) + 1}부대)`} onClick={() => onChallenge({ kind: 'league', opponent: o, squadId: q.id })}>{faction.squads.indexOf(q) + 1}부대</button>
                      ))}
                      <Reason id={`why-league-${key}`} reason={reason} />
                    </>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
