/** Del grafo cargado a lo que se dibuja: qué entidades se ven, con qué tamaño y color, y qué comunidades forman. */
import type { Analysis, Community, GraphNode, KnowledgeGraph } from '@/lib/types'
import type { SceneEdge, SceneGroup, SceneNode } from './scene'
import { relationKey } from './trace'
import type { TypeColor } from './types'
import type { View } from './view'

/** El tamaño dice cuántas relaciones tiene una entidad, y nada más. */
const nodeRadius = (degree: number) => Math.min(22, 4.6 + 1.9 * Math.sqrt(degree))
const EQUAL_RADIUS = 8

/** Relaciones de cada entidad dentro de lo cargado. Una entidad unida a sí misma no cuenta. */
export function degreesOf(graph: KnowledgeGraph | null) {
  const degrees = new Map<string, number>()
  graph?.edges.forEach(({ source, target }) => {
    if (source === target) return
    for (const id of [source, target]) degrees.set(id, (degrees.get(id) || 0) + 1)
  })
  return degrees
}

type Options = {
  analysis: Analysis | null
  byEntity: Map<string, Community>
  color: TypeColor
  degreeOf: (id: string) => number
  view: Pick<View, 'minDegree' | 'size'>
  /** Se dibujan aunque no lleguen a las relaciones mínimas: la elegida y las de la traza. */
  keep: Set<string | null>
}

export function buildScene(graph: KnowledgeGraph, options: Options) {
  const { analysis, byEntity, color, degreeOf, view, keep } = options
  const shown = graph.nodes.filter(
    ({ id }) => !view.minDegree || keep.has(id) || degreeOf(id) >= view.minDegree
  )

  // siempre en el mismo orden, para que el mismo grafo dé el mismo dibujo
  const place = new Map<string, number>()
  analysis?.communities.forEach((c) => c.nodes.forEach((id, i) => place.set(id, i)))
  const nodes = shown
    .map(({ id, properties }): SceneNode => {
      const community = byEntity.get(id)
      return {
        id,
        color: color(properties.entity_type),
        r: view.size === 'equal' ? EQUAL_RADIUS : nodeRadius(degreeOf(id)),
        community: community?.id,
        central: community?.name === id
      }
    })
    .sort(
      (a, b) =>
        (a.community ?? Infinity) - (b.community ?? Infinity) ||
        (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0) ||
        (a.id < b.id ? -1 : 1)
    )

  const ids = new Set(shown.map((n) => n.id))
  const edges = new Map<string, SceneEdge>()
  for (const { source, target, properties } of graph.edges) {
    const key = relationKey(source, target)
    if (source === target || edges.has(key) || !ids.has(source) || !ids.has(target)) continue
    edges.set(key, {
      a: source,
      b: target,
      label: String(properties.keywords || '')
        .split(',')[0]
        .trim(),
      w: Number(properties.weight) || 1
    })
  }

  const members = new Map<number, string[]>()
  for (const { id, community } of nodes) {
    if (community === undefined) continue
    const list = members.get(community)
    if (list) list.push(id)
    else members.set(community, [id])
  }
  const groups = (analysis?.communities || [])
    .map(({ id, name }): SceneGroup => ({ id, name, nodes: members.get(id) || [] }))
    .filter((group) => group.nodes.length > 1)

  return {
    nodes,
    edges: [...edges].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, edge]) => edge),
    groups,
    /** Entidades dibujadas de cada comunidad: pueden ser menos que las cargadas. */
    members
  }
}

export type Neighbour = { id: string; type: unknown; keywords: string; weight: number }

/** Las entidades unidas a una, de la relación con más peso a la que menos. */
export function neighboursOf(
  graph: KnowledgeGraph,
  entities: Map<string, GraphNode>,
  center: string
): Neighbour[] {
  const found = new Map<string, Neighbour>()
  for (const { source, target, properties } of graph.edges) {
    if (source === target || (source !== center && target !== center)) continue
    const id = source === center ? target : source
    found.set(id, {
      id,
      type: entities.get(id)?.properties.entity_type,
      keywords: String(properties.keywords || ''),
      weight: Number(properties.weight) || 1
    })
  }
  return [...found.values()].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
}

/** Las comunidades con las que se relaciona una, de más a menos relaciones. */
export function nearestCommunities(
  graph: KnowledgeGraph,
  byEntity: Map<string, Community>,
  center: Community
) {
  const found = new Map<number, { community: Community; relations: number }>()
  for (const { source, target } of graph.edges) {
    const a = byEntity.get(source)
    const b = byEntity.get(target)
    if (!a || !b || a.id === b.id || (a.id !== center.id && b.id !== center.id)) continue
    const community = a.id === center.id ? b : a
    found.set(community.id, { community, relations: (found.get(community.id)?.relations || 0) + 1 })
  }
  return [...found.values()].sort(
    (a, b) => b.relations - a.relations || a.community.id - b.community.id
  )
}
