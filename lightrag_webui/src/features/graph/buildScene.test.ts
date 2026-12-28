import { describe, expect, test } from 'bun:test'
import type { Analysis, Community, KnowledgeGraph } from '@/lib/types'
import { buildScene, degreesOf, nearestCommunities, neighboursOf } from './buildScene'

const node = (id: string, entity_type: string) => ({
  id,
  labels: [id],
  properties: { entity_type }
})
const relation = (source: string, target: string, weight = 1, keywords = '') => ({
  id: `${source}-${target}`,
  source,
  target,
  properties: { weight, keywords }
})
const graph = {
  nodes: [
    node('Hamilton', 'driver'),
    node('Leclerc', 'driver'),
    node('Ferrari', 'constructor'),
    node('Monza', 'circuit'),
    node('Suelto', 'event')
  ],
  edges: [
    relation('Hamilton', 'Ferrari', 3, 'corre para, temporada 2025'),
    relation('Leclerc', 'Ferrari', 5, 'corre para'),
    relation('Ferrari', 'Monza', 1, 'carrera de casa'),
    // la misma pareja al revés y una entidad unida a sí misma
    relation('Ferrari', 'Hamilton', 1),
    relation('Monza', 'Monza', 1)
  ],
  is_truncated: false
} as unknown as KnowledgeGraph

const team = { id: 1, name: 'Ferrari', nodes: ['Ferrari', 'Leclerc', 'Hamilton'] } as Community
const place = { id: 2, name: 'Monza', nodes: ['Monza'] } as Community
const analysis = { communities: [team, place] } as Analysis
const byEntity = new Map([team, place].flatMap((c) => c.nodes.map((id) => [id, c] as const)))
const entities = new Map(graph.nodes.map((n) => [n.id, n]))
const degrees = new Map([
  ['Hamilton', 1],
  ['Leclerc', 1],
  ['Ferrari', 3],
  ['Monza', 1]
])

const scene = (view: Partial<{ minDegree: number; size: 'degree' | 'equal' }> = {}, keep = '') =>
  buildScene(graph, {
    analysis,
    byEntity,
    color: String,
    degreeOf: (id) => degrees.get(id) || 0,
    view: { minDegree: 0, size: 'degree', ...view },
    keep: new Set([keep || null])
  })
const ids = (s: ReturnType<typeof scene>) => s.nodes.map((n) => n.id)

describe('lo que se dibuja', () => {
  test('una relación por pareja y ninguna de una entidad consigo misma', () => {
    expect(scene().edges.map((e) => [e.a, e.b, e.w, e.label])).toEqual([
      ['Hamilton', 'Ferrari', 3, 'corre para'],
      ['Leclerc', 'Ferrari', 5, 'corre para'],
      ['Ferrari', 'Monza', 1, 'carrera de casa']
    ])
  })

  test('cada comunidad junta y en su orden; las sueltas, al final', () => {
    expect(ids(scene())).toEqual(['Ferrari', 'Leclerc', 'Hamilton', 'Monza', 'Suelto'])
    expect(scene().nodes.find((n) => n.central && n.community === 1)?.id).toBe('Ferrari')
  })

  test('una comunidad de una sola entidad no lleva halo', () => {
    expect(scene().groups.map((g) => g.name)).toEqual(['Ferrari'])
  })

  test('más relaciones, punto más grande, salvo que se pidan iguales', () => {
    const [ferrari, leclerc] = scene().nodes
    expect(ferrari.r).toBeGreaterThan(leclerc.r)
    expect(new Set(scene({ size: 'equal' }).nodes.map((n) => n.r)).size).toBe(1)
  })

  test('el mínimo de relaciones oculta entidades, menos la elegida', () => {
    expect(ids(scene({ minDegree: 2 }))).toEqual(['Ferrari'])
    const kept = scene({ minDegree: 2 }, 'Monza')
    expect(ids(kept)).toEqual(['Ferrari', 'Monza'])
    expect(kept.edges).toHaveLength(1)
  })
})

describe('alrededor de una entidad', () => {
  test('sus relaciones se cuentan sin las que tiene consigo misma', () => {
    expect(degreesOf(graph).get('Monza')).toBe(1)
    expect(degreesOf(null).size).toBe(0)
  })

  test('los vecinos van de más a menos peso', () => {
    expect(neighboursOf(graph, entities, 'Ferrari').map((n) => n.id)).toEqual([
      'Leclerc',
      'Hamilton',
      'Monza'
    ])
  })

  test('las comunidades cercanas dicen cuántas relaciones hay entre las dos', () => {
    expect(
      nearestCommunities(graph, byEntity, place).map((n) => [n.community.name, n.relations])
    ).toEqual([['Ferrari', 1]])
  })
})
