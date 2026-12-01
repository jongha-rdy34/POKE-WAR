/** league: the trainer's main party (본대) moves one node a month inside own territory (SPEC-start-and-league §2). */
import type { ContentPack } from '../../content/load.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, NodeId } from '../../core/types.ts'

/** Neighbours by in-region edges (land and water routes) and cross-region land links. */
export function adjacentNodes(node: NodeId, content: ContentPack): NodeId[] {
  const edges = [...content.regions.flatMap(r => r.edges), ...content.connections.filter(e => e.kind === 'land')]
  return [...new Set(edges.flatMap(e => (e.from === node ? [e.to] : e.to === node ? [e.from] : [])))]
}

type MoveArmy = Extract<Command, { type: 'move-army' }>

export const moveArmy: CommandHandler<MoveArmy> = {
  validate(state, cmd, content) {
    const f = state.factions.find(x => x.id === cmd.faction)!
    if (f.armyMovedTurn === state.turn) return 'army already moved this month'
    if (!adjacentNodes(f.armyNodeId, content).includes(cmd.to)) return `"${cmd.to}" is not adjacent to the army`
    if (state.nodes.find(n => n.id === cmd.to)?.owner !== cmd.faction) return 'the army can only move inside own territory'
    return null
  },
  apply(state, cmd) {
    const f = state.factions.find(x => x.id === cmd.faction)!
    return {
      ...state,
      factions: state.factions.map(x => (x.id === cmd.faction ? { ...x, armyNodeId: cmd.to, armyMovedTurn: state.turn } : x)),
      log: [...state.log, { turn: state.turn, type: 'army-moved', faction: cmd.faction, from: f.armyNodeId, to: cmd.to }],
    }
  },
}
