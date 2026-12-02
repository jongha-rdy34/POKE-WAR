import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState } from '../../core/types.ts'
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
  const leagueBlock = validateLeague(game, { type: 'challenge-league', faction: faction.id, tactic: 'aggressive', units: probe }, content)
  return (
    <section className="panel" aria-labelledby="league-title">
      <h3 id="league-title">
        리그 <small>배지 {faction.badges}/8 · 사천왕 {faction.league.eliteFourCleared ? '통과' : `${faction.league.eliteFourBest}/4`} · {faction.league.champion ? '챔피언' : '챔피언 아님'}</small>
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
      <p>
        <button type="button" disabled={leagueBlock !== null} aria-describedby={leagueBlock ? 'why-league' : undefined} onClick={() => onChallenge({ kind: 'league' })}>사천왕 → 챔피언 도전</button>{' '}
        <Reason id="why-league" reason={leagueBlock} />
      </p>
    </section>
  )
}
