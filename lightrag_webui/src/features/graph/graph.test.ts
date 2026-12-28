import { describe, expect, test } from 'bun:test'
import { Boxes, tagBox } from './boxes'
import { halo, inside, type Pt } from './hulls'
import {
  arrange,
  basePositions,
  circle,
  HALO_PAD,
  type LayoutEdge,
  LayoutMemory,
  type LayoutNode,
  SPACING
} from './layout'
import { similarity, similarNames } from './similar'
import { outside, ring } from './trace'
import { PALETTE, typeColor, typeKey, typeName, typeSlots } from './types'

// tres equipos con sus pilotos, unidos entre sí por relaciones sueltas
const TEAMS = ['Mercedes', 'Ferrari', 'McLaren']
const nodes: LayoutNode[] = TEAMS.flatMap((t, c) =>
  [t, 1, 2, 3, 4, 5].map((n) => ({
    id: n === t ? t : `${t} ${n}`,
    r: 8,
    community: c + 1,
    central: n === t
  }))
)
const edges: LayoutEdge[] = [
  ...TEAMS.flatMap((t) => [1, 2, 3, 4, 5].map((n) => ({ a: t, b: `${t} ${n}`, w: 1 }))),
  { a: 'Mercedes 1', b: 'Ferrari 1', w: 2 },
  { a: 'Ferrari 2', b: 'McLaren 2', w: 1 },
  { a: 'McLaren 3', b: 'Mercedes 3', w: 1 }
]
const at = (pos: Map<string, Pt>, c: number) =>
  nodes.filter((n) => n.community === c).map((n) => pos.get(n.id)!)
const crossings = (pos: Map<string, Pt>) => {
  const halos = [1, 2, 3].map((c) => halo(at(pos, c), HALO_PAD))
  return halos.flatMap((h, i) =>
    halos.flatMap((o, j) => (i === j ? [] : o.filter((p) => inside(h, p))))
  ).length
}
const width = (pts: Pt[]) =>
  Math.max(...pts.map((p) => p.x)) -
  Math.min(...pts.map((p) => p.x)) +
  Math.max(...pts.map((p) => p.y)) -
  Math.min(...pts.map((p) => p.y))

describe('reparto de los puntos', () => {
  const base = basePositions(nodes, edges)

  test('el mismo grafo da siempre el mismo dibujo', () => {
    expect([...basePositions(nodes, edges)]).toEqual([...base])
    const a = arrange(nodes, edges, base, { cohesion: 0.6, aspect: 1.3 })
    expect([...arrange(nodes, edges, base, { cohesion: 0.6, aspect: 1.3 }).pos]).toEqual([...a.pos])
  })

  test('con la cohesión habitual cada halo contiene a los suyos y no pisa a los demás', () => {
    for (const cohesion of [0.6, 0.8, 1]) {
      const { pos } = arrange(nodes, edges, base, { cohesion, aspect: 1.3 })
      expect(crossings(pos)).toBe(0)
      for (const c of [1, 2, 3]) {
        const h = halo(at(pos, c), HALO_PAD)
        expect(at(pos, c).every((p) => inside(h, p))).toBe(true)
      }
    }
  })

  test('sin cohesión queda Force Atlas tal cual, salvo el centrado', () => {
    const { pos } = arrange(nodes, edges, base, { cohesion: 0, aspect: 1.3 })
    const shift = {
      x: pos.get('Mercedes')!.x - base.get('Mercedes')!.x,
      y: pos.get('Mercedes')!.y - base.get('Mercedes')!.y
    }
    const far = nodes.filter(
      (n) =>
        Math.hypot(
          pos.get(n.id)!.x - base.get(n.id)!.x - shift.x,
          pos.get(n.id)!.y - base.get(n.id)!.y - shift.y
        ) >
        SPACING * 0.5
    )
    expect(far).toEqual([])
  })

  test('más cohesión, comunidades más juntas', () => {
    const size = (cohesion: number) => {
      const { pos } = arrange(nodes, edges, base, { cohesion, aspect: 1.3 })
      return width(at(pos, 1))
    }
    expect(size(1)).toBeLessThan(size(0.6))
  })

  test('los nodos no se tapan con ninguna cohesión', () => {
    for (const cohesion of [0, 0.3, 0.6, 1]) {
      const list = [...arrange(nodes, edges, base, { cohesion, aspect: 1.3 }).pos.values()]
      const closest = Math.min(
        ...list.flatMap((p, i) => list.slice(i + 1).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))
      )
      expect(closest).toBeGreaterThan(20)
    }
  })

  test('al añadir vecinos, las comunidades que ya se veían apenas se mueven', () => {
    const before = arrange(nodes, edges, base, { cohesion: 0.6, aspect: 1.3 })
    const more = [...nodes, { id: 'Nueva', r: 8, community: 1 }]
    const links = [...edges, { a: 'Nueva', b: 'Mercedes', w: 1 }]
    const next = basePositions(more, links, base)
    expect(next.get('Ferrari')).toEqual(base.get('Ferrari')!)
    const after = arrange(more, links, next, {
      cohesion: 0.6,
      aspect: 1.3,
      centers: before.centers
    })
    for (const c of [1, 2, 3])
      expect(
        Math.hypot(
          after.centers.get(c)!.x - before.centers.get(c)!.x,
          after.centers.get(c)!.y - before.centers.get(c)!.y
        )
      ).toBeLessThan(SPACING)
  })

  test('una entidad cuyas relaciones no se ven sigue dentro de su comunidad', () => {
    const quiet = { id: 'Mercedes 9', r: 6, community: 1 }
    const all = [...nodes, quiet]
    const { pos } = arrange(all, edges, basePositions(all, edges), { cohesion: 0.6, aspect: 1.3 })
    expect(inside(halo(at(pos, 1), HALO_PAD), pos.get(quiet.id)!)).toBe(true)
  })

  test('las entidades sin relaciones van debajo, fuera de los halos', () => {
    const loose = [
      { id: 'Imola', r: 6 },
      { id: 'Zandvoort', r: 6 }
    ]
    const { pos } = arrange([...nodes, ...loose], edges, base, { cohesion: 0.6, aspect: 1.3 })
    const bottom = Math.max(...nodes.map((n) => pos.get(n.id)!.y))
    for (const n of loose) expect(pos.get(n.id)!.y).toBeGreaterThan(bottom + HALO_PAD)
  })

  test('en círculo, cada comunidad ocupa un arco seguido', () => {
    const { pos } = circle(nodes, edges)
    const c = { x: 0, y: 0 }
    pos.forEach((p) => {
      c.x += p.x / pos.size
      c.y += p.y / pos.size
    })
    const order = [...nodes]
      .sort(
        (a, b) =>
          Math.atan2(pos.get(a.id)!.y - c.y, pos.get(a.id)!.x - c.x) -
          Math.atan2(pos.get(b.id)!.y - c.y, pos.get(b.id)!.x - c.x)
      )
      .map((n) => n.community)
    expect(order.filter((x, i) => x !== order[(i + 1) % order.length]).length).toBe(3)
  })

  test('grafos sin relaciones, con una entidad o vacíos', () => {
    expect(arrange([], [], new Map(), { cohesion: 0.6, aspect: 1 }).pos.size).toBe(0)
    expect([
      ...arrange([{ id: 'Monza', r: 6 }], [], basePositions([{ id: 'Monza', r: 6 }], []), {
        cohesion: 0.6,
        aspect: 1
      }).pos.values()
    ]).toEqual([{ x: 0, y: 0 }])
  })
})

describe('tipos de entidad', () => {
  test('mayúsculas y espacios no crean tipos nuevos', () => {
    expect(typeKey(' Driver ')).toBe('driver')
    expect(typeName('DRIVER')).toBe('Piloto')
    expect(typeName('nave_espacial')).toBe('Nave espacial')
    expect(typeName(null)).toBe('Sin tipo')
    expect(typeName('constructor')).toBe('Equipo')
  })

  test('piloto azul, equipo violeta y circuito cian, vengan en el orden que vengan', () => {
    for (const list of [
      ['driver', 'circuit', 'constructor'],
      ['constructor', 'circuit', 'driver']
    ]) {
      const color = typeColor(typeSlots(list), 'dark')
      expect([color('driver'), color('Constructor'), color('circuit')]).toEqual(
        PALETTE.dark.slice(0, 3)
      )
    }
  })

  test('ningún color repetido hasta doce tipos; a partir de ahí, gris', () => {
    const many = Array.from({ length: 15 }, (_, i) => `tipo ${i}`)
    const color = typeColor(typeSlots(many), 'light', 'gris')
    const used = many.map(color)
    expect(new Set(used.slice(0, 12)).size).toBe(12)
    expect(used.slice(12)).toEqual(['gris', 'gris', 'gris'])
    expect(typeColor(typeSlots(['unknown', 'driver']), 'dark', 'gris')('UNKNOWN')).toBe('gris')
  })
})

describe('nombres parecidos', () => {
  test('encuentra variantes del mismo nombre', () => {
    const all = [
      'Lewis Hamilton',
      'L. Hamilton',
      'Hamilton',
      'Nico Rosberg',
      'Mercedes',
      'Univ. de Sevilla',
      'Universidad de Sevilla'
    ]
    expect(similarNames('Lewis Hamilton', all)).toEqual(['L. Hamilton', 'Hamilton'])
    expect(similarNames('Universidad de Sevilla', all)).toEqual(['Univ. de Sevilla'])
    expect(similarity('Mónaco', 'monaco')).toBe(1)
  })

  test('no confunde nombres que solo cambian en un número ni nombres distintos', () => {
    expect(similarity('Gran Premio 2012', 'Gran Premio 2013')).toBe(0)
    expect(similarNames('Carlos Sainz', ['Charles Leclerc', 'Sergio Pérez', 'Suzuka'])).toEqual([])
    expect(similarNames('Lewis Hamilton', ['L. Norris'])).toEqual([])
  })
})

describe('memoria del dibujo', () => {
  const asked = {
    view: 'f1db',
    groups: TEAMS,
    resolution: 1,
    circular: false,
    cohesion: 0.6,
    aspect: 1.3
  }
  const moved = (a: Map<string, Pt>, b: Map<string, Pt>) =>
    Math.max(
      ...[...b.keys()]
        .filter((id) => a.has(id))
        .map((id) => Math.hypot(a.get(id)!.x - b.get(id)!.x, a.get(id)!.y - b.get(id)!.y))
    )

  test('ocultar entidades y volver a enseñarlas no descoloca a las demás', () => {
    const memory = new LayoutMemory()
    const all = memory.place(nodes, edges, asked)
    const fewer = nodes.filter((n) => !/[45]$/.test(n.id))
    const ids = new Set(fewer.map((n) => n.id))
    memory.place(
      fewer,
      edges.filter((e) => ids.has(e.a) && ids.has(e.b)),
      asked
    )
    expect(moved(all, memory.place(nodes, edges, asked))).toBeLessThan(width([...all.values()]) / 4)
  })

  test('pasar por el círculo y volver deja el mismo dibujo', () => {
    const memory = new LayoutMemory()
    const first = memory.place(nodes, edges, asked)
    expect(moved(first, memory.place(nodes, edges, { ...asked, circular: true }))).toBeGreaterThan(
      1
    )
    expect([...memory.place(nodes, edges, asked)]).toEqual([...first])
  })

  test('cuando el grafo crece, cada comunidad sigue en su sitio aunque cambie de número', () => {
    const memory = new LayoutMemory()
    const before = memory.place(nodes, edges, asked)
    // McLaren pasa a ser la mayor: de comunidad 3 a comunidad 1, y las otras dos bajan un puesto
    const number = [0, 2, 3, 1]
    const signed = Array.from({ length: 4 }, (_, i): LayoutNode => ({
      id: `Fichaje ${i}`,
      r: 8,
      community: 1
    }))
    const after = memory.place(
      [...nodes.map((n) => ({ ...n, community: number[n.community!] })), ...signed],
      [...edges, ...signed.map((n) => ({ a: 'McLaren', b: n.id, w: 1 }))],
      { ...asked, groups: ['McLaren', 'Mercedes', 'Ferrari'] }
    )
    const middle = (pos: Map<string, Pt>, team: string) => {
      const pts = nodes.filter((n) => n.id.startsWith(team)).map((n) => pos.get(n.id)!)
      return {
        x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
        y: pts.reduce((s, p) => s + p.y, 0) / pts.length
      }
    }
    const towards = (pos: Map<string, Pt>, a: string, b: string) => {
      const [p, q] = [middle(pos, a), middle(pos, b)]
      return Math.atan2(q.y - p.y, q.x - p.x)
    }
    for (const [a, b] of [
      ['Mercedes', 'Ferrari'],
      ['Ferrari', 'McLaren'],
      ['McLaren', 'Mercedes']
    ]) {
      expect(Math.cos(towards(after, a, b) - towards(before, a, b))).toBeGreaterThan(0.9)
    }
  })

  test('con más del doble de puntos conviene repartirlos todos otra vez', () => {
    const memory = new LayoutMemory()
    expect(memory.outgrown(1000)).toBe(false)
    memory.place(nodes, edges, asked)
    expect(memory.outgrown(nodes.length * 2)).toBe(false)
    expect(memory.outgrown(nodes.length * 2 + 1)).toBe(true)
    // crecer poco a poco no cuenta como empezar de nuevo
    memory.place(
      [...nodes, { id: 'Otro', r: 8 }],
      [...edges, { a: 'Otro', b: 'Ferrari', w: 1 }],
      asked
    )
    expect(memory.outgrown(nodes.length * 2 + 1)).toBe(true)
  })

  test('otro grafo empieza de cero', () => {
    const memory = new LayoutMemory()
    const first = memory.place(nodes, edges, asked)
    memory.place(nodes.slice(0, 6), edges.slice(0, 5), { ...asked, view: 'otro' })
    expect([...memory.place(nodes, edges, asked)]).toEqual([...first])
  })
})

describe('rótulos de las comunidades', () => {
  const page = { x: 4, y: 4, w: 382, h: 500 }
  const halo = [
    { x: 330, y: 100 },
    { x: 330, y: 220 }
  ]

  test('van encima del halo y no se salen del lienzo', () => {
    expect(tagBox(halo, 130, 22, page, new Boxes())).toEqual({ x: 256, y: 89, w: 130, h: 22 })
    expect(tagBox([{ x: 10, y: 100 }], 130, 22, page, new Boxes())!.x).toBe(4)
  })

  test('si encima choca con otro rótulo, van debajo', () => {
    const taken = new Boxes()
    taken.add({ x: 118, y: 90, w: 160, h: 22 })
    expect(tagBox(halo, 130, 22, page, taken)!.y).toBe(209)
  })

  test('sin sitio libre, o con el halo fuera de la vista, no hay rótulo', () => {
    const taken = new Boxes()
    taken.add({ x: 0, y: 0, w: 390, h: 400 })
    expect(tagBox(halo, 130, 22, page, taken)).toBeNull()
    expect(
      tagBox(
        [
          { x: 500, y: 100 },
          { x: 500, y: -40 }
        ],
        130,
        22,
        page,
        new Boxes()
      )
    ).toBeNull()
  })
})

describe('dibujo pequeño de la traza', () => {
  const relations: [string, string][] = [
    ['Hamilton', 'Mercedes'],
    ['Mercedes', 'Hamilton'],
    ['Senna', 'Silverstone'],
    ['Prost', 'Silverstone']
  ]
  const trace = { entities: ['Silverstone', 'Hamilton', 'Mercedes'], relations }

  test('junta las entidades que se relacionan y solo pinta las relaciones entre ellas', () => {
    const { names, links } = ring(trace)
    expect([...names].sort()).toEqual([...trace.entities].sort())
    expect(Math.abs(names.indexOf('Hamilton') - names.indexOf('Mercedes'))).toBe(1)
    expect(links).toHaveLength(1)
  })

  test('dice qué parte de lo recuperado no se ve', () => {
    expect(outside(trace, 3, 1)).toBe('1 de 3 relaciones queda entre ellas.')
    expect(outside(trace, 2, 0)).toBe(
      'Las 2 más relacionadas de 3 entidades. Ninguna de las 3 relaciones queda entre ellas.'
    )
    expect(
      outside({ entities: ['Hamilton', 'Mercedes'], relations: relations.slice(0, 2) }, 2, 1)
    ).toBe('')
  })
})
