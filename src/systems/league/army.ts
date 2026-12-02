/** Map adjacency for squads (the old main party is a squad since SPEC-delta-playtest1 R4). */
import type { ContentPack } from '../../content/load.ts'
import type { NodeId } from '../../core/types.ts'

/** Neighbours by in-region edges (land and water routes) and cross-region land links. */
export function adjacentNodes(node: NodeId, content: ContentPack): NodeId[] {
  const edges = [...content.regions.flatMap(r => r.edges), ...content.connections.filter(e => e.kind === 'land')]
  return [...new Set(edges.flatMap(e => (e.from === node ? [e.to] : e.to === node ? [e.from] : [])))]
}
