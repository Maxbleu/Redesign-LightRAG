/**
 * Dónde va cada entidad en el lienzo. Dos pasos con significados distintos:
 *
 * 1. Force Atlas: solo cuentan las relaciones y su peso. Lo relacionado se acerca, lo demás se aleja.
 * 2. Cohesión: junta a cada comunidad y separa unas de otras. Con 0 se ve el paso 1 tal cual.
 *
 * Las unidades son píxeles con el zoom al 100 % de escala, con la «y» hacia abajo. El mismo grafo da
 * siempre el mismo dibujo.
 */
import Graph from 'graphology'
import forceAtlas2 from 'graphology-layout-forceatlas2'
import { type Pt } from './hulls'

/** Distancia cómoda entre dos entidades con su nombre. */
export const SPACING = 64
/** Margen entre una entidad y el halo de su comunidad. */
export const HALO_PAD = 46

/** `central`: da nombre a su comunidad y lleva siempre el suyo escrito, así que necesita más sitio. */
export type LayoutNode = { id: string; r: number; community?: number; central?: boolean }
export type LayoutEdge = { a: string; b: string; w: number }
export type Arranged = { pos: Map<string, Pt>; centers: Map<number, Pt> }

const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
const mean = (pts: Pt[]): Pt => ({
  x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
  y: pts.reduce((s, p) => s + p.y, 0) / pts.length
})

function byCommunity(nodes: LayoutNode[]) {
  const groups = new Map<number, LayoutNode[]>()
  for (const n of nodes) {
    if (n.community === undefined) continue
    const g = groups.get(n.community)
    if (g) g.push(n)
    else groups.set(n.community, [n])
  }
  // con un solo miembro a la vista no hay grupo que dibujar
  groups.forEach((g, id) => {
    if (g.length < 2) groups.delete(id)
  })
  return new Map([...groups].sort((a, b) => a[0] - b[0]))
}

/** Parejas a menos de `reach`, sin comparar todos con todos. */
function closePairs(pts: Pt[], reach: number, visit: (i: number, j: number) => void) {
  const cells = new Map<string, number[]>()
  const key = (cx: number, cy: number) => `${cx}:${cy}`
  pts.forEach((p, i) => {
    const k = key(Math.floor(p.x / reach), Math.floor(p.y / reach))
    const c = cells.get(k)
    if (c) c.push(i)
    else cells.set(k, [i])
  })
  pts.forEach((p, i) => {
    const cx = Math.floor(p.x / reach)
    const cy = Math.floor(p.y / reach)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const j of cells.get(key(cx + dx, cy + dy)) || []) if (j > i) visit(i, j)
  })
}

/** Separa los puntos que están a menos de lo que necesitan. Devuelve si tuvo que mover alguno. */
function separate(
  pts: Pt[],
  need: (i: number, j: number) => number,
  reach: number,
  strength = 0.5
): boolean {
  let moved = false
  closePairs(pts, reach, (i, j) => {
    const a = pts[i]
    const b = pts[j]
    let dx = b.x - a.x
    let dy = b.y - a.y
    let d = Math.hypot(dx, dy)
    const lack = need(i, j) - d
    if (lack <= 0.01) return
    if (d < 0.01) {
      dx = Math.cos(i * GOLDEN)
      dy = Math.sin(i * GOLDEN)
      d = 1
    }
    const k = (lack * strength) / d
    a.x -= dx * k
    a.y -= dy * k
    b.x += dx * k
    b.y += dy * k
    moved = true
  })
  return moved
}

// ---------------------------------------------------------------------------- paso 1: Force Atlas
function forceAtlas(nodes: LayoutNode[], edges: LayoutEdge[]): Map<string, Pt> {
  const g = new Graph({ type: 'undirected', multi: false })
  // punto de partida: cada comunidad en su sitio, para que el resultado no dependa del azar
  const groups = [...byCommunity(nodes).values()]
  const seat = new Map<string, Pt>()
  groups.forEach((members, i) => {
    const a = (i / groups.length) * Math.PI * 2
    const far = groups.length > 1 ? 10 * Math.sqrt(nodes.length) : 0
    members.forEach((n, k) =>
      seat.set(n.id, {
        x: Math.cos(a) * far + Math.sqrt(k) * 4 * Math.cos(k * GOLDEN),
        y: Math.sin(a) * far + Math.sqrt(k) * 4 * Math.sin(k * GOLDEN)
      })
    )
  })
  nodes.forEach((n, i) => {
    const p = seat.get(n.id) || {
      x: Math.sqrt(i + 1) * 6 * Math.cos(i * GOLDEN),
      y: Math.sqrt(i + 1) * 6 * Math.sin(i * GOLDEN)
    }
    g.addNode(n.id, { x: p.x, y: p.y })
  })
  // el peso cuenta, pero una relación con 40 menciones no arrastra 40 veces más
  edges.forEach((e) => g.mergeEdge(e.a, e.b, { weight: 1 + Math.log2(Math.max(1, e.w)) }))
  forceAtlas2.assign(g, {
    iterations: nodes.length > 2500 ? 40 : nodes.length > 800 ? 90 : nodes.length > 300 ? 160 : 320,
    getEdgeWeight: 'weight',
    settings: {
      ...forceAtlas2.inferSettings(g),
      edgeWeightInfluence: 1,
      gravity: 0.6,
      scalingRatio: 6,
      strongGravityMode: false,
      barnesHutOptimize: nodes.length > 400
    }
  })
  const pos = new Map<string, Pt>()
  g.forEachNode((id, a) => pos.set(id, { x: a.x, y: a.y }))
  return pos
}

/** Gira y refleja el dibujo: lo más largo en horizontal y la comunidad 1 arriba a la izquierda. */
function orient(pos: Map<string, Pt>, first: LayoutNode[] | undefined) {
  const pts = [...pos.values()]
  const c = mean(pts)
  let xx = 0,
    yy = 0,
    xy = 0
  pts.forEach((p) => {
    p.x -= c.x
    p.y -= c.y
    xx += p.x * p.x
    yy += p.y * p.y
    xy += p.x * p.y
  })
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy)
  const cos = Math.cos(-angle)
  const sin = Math.sin(-angle)
  pts.forEach((p) => {
    const { x, y } = p
    p.x = x * cos - y * sin
    p.y = x * sin + y * cos
  })
  if (!first?.length) return
  const lead = mean(first.map((n) => pos.get(n.id)!))
  pts.forEach((p) => {
    if (lead.x > 0) p.x = -p.x
    if (lead.y > 0) p.y = -p.y
  })
}

/** Lleva el dibujo a la escala del lienzo: la separación habitual entre vecinos pasa a ser SPACING. */
function rescale(pos: Map<string, Pt>) {
  const pts = [...pos.values()]
  if (pts.length < 2) return
  const nearest = pts
    .map((p, i) => {
      let best = Infinity
      // con miles de nodos basta una muestra
      const step = Math.max(1, Math.floor(pts.length / 600))
      for (let j = i % step; j < pts.length; j += step)
        if (j !== i) best = Math.min(best, Math.hypot(pts[j].x - p.x, pts[j].y - p.y))
      return best
    })
    .filter((d) => d > 0 && Number.isFinite(d))
    .sort((a, b) => a - b)
  const usual = nearest[Math.floor(nearest.length / 2)] || 1
  pts.forEach((p) => {
    p.x *= SPACING / usual
    p.y *= SPACING / usual
  })
}

/**
 * Posiciones del paso 1. Con `prev` solo se colocan las entidades nuevas, junto a sus vecinas:
 * lo que ya estaba en el lienzo no se mueve.
 */
export function basePositions(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  prev?: Map<string, Pt>
): Map<string, Pt> {
  const linked = new Map<string, string[]>()
  const join = (a: string, b: string) => {
    const l = linked.get(a)
    if (l) l.push(b)
    else linked.set(a, [b])
  }
  edges.forEach((e) => {
    join(e.a, e.b)
    join(e.b, e.a)
  })
  const known = new Map<string, Pt>()
  nodes.forEach((n) => {
    const p = prev?.get(n.id)
    if (p) known.set(n.id, { ...p })
  })
  if (!known.size) {
    const connected = nodes.filter((n) => linked.has(n.id))
    if (connected.length) {
      const pos = forceAtlas(connected, edges)
      orient(pos, [...byCommunity(connected).values()][0])
      rescale(pos)
      pos.forEach((p, id) => known.set(id, p))
    }
    joinCommunity(nodes, known)
    return known
  }
  // las más conectadas con lo que ya se ve, primero; las demás se apoyan en ellas
  let waiting = nodes.filter((n) => !known.has(n.id) && linked.has(n.id))
  for (let round = 0; waiting.length && round < 12; round++) {
    const ready = waiting.filter((n) => linked.get(n.id)!.some((m) => known.has(m)))
    if (!ready.length) break
    const placed = ready.map((n, i) => {
      const c = mean(
        linked
          .get(n.id)!
          .filter((m) => known.has(m))
          .map((m) => known.get(m)!)
      )
      return [
        n.id,
        {
          x: c.x + Math.cos(i * GOLDEN) * SPACING * (0.8 + 0.12 * Math.sqrt(i)),
          y: c.y + Math.sin(i * GOLDEN) * SPACING * (0.8 + 0.12 * Math.sqrt(i))
        }
      ] as const
    })
    placed.forEach(([id, p]) => known.set(id, p))
    waiting = waiting.filter((n) => !known.has(n.id))
  }
  joinCommunity(nodes, known)
  const edge = Math.max(0, ...[...known.values()].map((p) => p.x)) + SPACING * 2
  waiting
    .filter((n) => !known.has(n.id))
    .forEach((n, i) =>
      known.set(n.id, {
        x: edge + Math.cos(i * GOLDEN) * SPACING * Math.sqrt(i),
        y: Math.sin(i * GOLDEN) * SPACING * Math.sqrt(i)
      })
    )
  return known
}

/** Una entidad cuyas relaciones quedan fuera de la vista sigue siendo de su comunidad: va con ella. */
function joinCommunity(nodes: LayoutNode[], known: Map<string, Pt>) {
  let away = 0
  byCommunity(nodes).forEach((members) => {
    const seen = members.filter((n) => known.has(n.id)).map((n) => known.get(n.id)!)
    const missing = members.filter((n) => !known.has(n.id))
    if (!missing.length) return
    const c = seen.length
      ? mean(seen)
      : { x: Math.cos(away * GOLDEN) * SPACING * 6, y: Math.sin(away++ * GOLDEN) * SPACING * 6 }
    missing.forEach((n, i) =>
      known.set(n.id, {
        x: c.x + Math.cos(i * GOLDEN) * SPACING * Math.sqrt(i + 1),
        y: c.y + Math.sin(i * GOLDEN) * SPACING * Math.sqrt(i + 1)
      })
    )
  })
}

// ---------------------------------------------------------------------------- paso 2: cohesión
/** Reparte a los miembros de una comunidad en un círculo compacto, con lo más conectado en el centro. */
function compact(members: LayoutNode[], from: Pt[], links: [number, number][]): Pt[] {
  const n = members.length
  const degree = new Array(n).fill(0)
  links.forEach(([i, j]) => {
    degree[i]++
    degree[j]++
  })
  const top = Math.max(1, ...degree)
  const room = SPACING * 0.62 * Math.sqrt(n)
  const far = Math.max(1, ...from.map((p) => Math.hypot(p.x, p.y)))
  const pts = from.map((p) => ({ x: (p.x / far) * room, y: (p.y / far) * room }))
  const need = (i: number, j: number) =>
    Math.max(
      SPACING * (members[i].central || members[j].central ? 1.3 : 1),
      members[i].r + members[j].r + 34
    )
  const rounds = n > 400 ? 50 : 110
  for (let it = 0; it < rounds; it++) {
    const cool = 1 - it / rounds
    links.forEach(([i, j]) => {
      const dx = pts[j].x - pts[i].x
      const dy = pts[j].y - pts[i].y
      const d = Math.hypot(dx, dy) || 1
      const pull = ((d - SPACING * 1.15) / d) * 0.05 * cool
      if (pull <= 0) return
      pts[i].x += dx * pull
      pts[i].y += dy * pull
      pts[j].x -= dx * pull
      pts[j].y -= dy * pull
    })
    pts.forEach((p, i) => {
      const g = (0.012 + 0.07 * (degree[i] / top) ** 2) * cool
      p.x -= p.x * g
      p.y -= p.y * g
    })
    separate(pts, need, SPACING * 1.4)
  }
  for (let it = 0; it < 30 && separate(pts, need, SPACING * 1.4); it++);
  const c = mean(pts)
  return pts.map((p) => ({ x: p.x - c.x, y: p.y - c.y }))
}

/** El reparto compacto no depende de la cohesión: se guarda para que mover el deslizador sea inmediato. */
const compacted = new WeakMap<Map<string, Pt>, Map<string, Pt[]>>()
function compactOnce(
  base: Map<string, Pt>,
  members: LayoutNode[],
  from: Pt[],
  links: [number, number][]
): Pt[] {
  if (!compacted.has(base)) compacted.set(base, new Map())
  const saved = compacted.get(base)!
  const key = members.map((n) => n.id).join('\n')
  if (!saved.has(key)) saved.set(key, compact(members, from, links))
  return saved.get(key)!
}

type Disc = Pt & { r: number }

/** Coloca los círculos de las comunidades sin que se pisen y cerca de aquellas con las que más se relacionan. */
function pack(
  discs: Disc[],
  links: [number, number, number][],
  gap: number,
  apart: number,
  aspect: number,
  settled: boolean
) {
  const push = () => {
    let moved = false
    for (let i = 0; i < discs.length; i++)
      for (let j = i + 1; j < discs.length; j++) {
        const a = discs[i]
        const b = discs[j]
        let dx = b.x - a.x
        let dy = b.y - a.y
        let d = Math.hypot(dx, dy)
        const lack = (a.r + b.r + gap) * apart - d
        if (lack <= 0.5) continue
        if (d < 0.01) {
          dx = Math.cos(j * GOLDEN)
          dy = Math.sin(j * GOLDEN)
          d = 1
        }
        // la pequeña cede más sitio que la grande
        const share = (b.r * b.r) / (a.r * a.r + b.r * b.r)
        a.x -= (dx / d) * lack * share
        a.y -= (dy / d) * lack * share
        b.x += (dx / d) * lack * (1 - share)
        b.y += (dy / d) * lack * (1 - share)
        moved = true
      }
    return moved
  }
  const strongest = Math.max(1e-9, ...links.map((l) => l[2]))
  const rounds = settled ? 0 : discs.length > 80 ? 120 : 260
  for (let it = 0; it < rounds; it++) {
    const cool = (1 - it / rounds) * apart
    // gravedad hacia el centro, más fuerte en vertical si el hueco libre es apaisado
    discs.forEach((p) => {
      p.x -= (p.x * 0.03 * cool) / aspect
      p.y -= p.y * 0.03 * cool * aspect
    })
    for (const [i, j, w] of links) {
      const a = discs[i]
      const b = discs[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 1
      const loose = d - (a.r + b.r + gap)
      if (loose <= 0) continue
      const k = ((loose * 0.04 * cool) / d) * (w / strongest)
      a.x += dx * k
      a.y += dy * k
      b.x -= dx * k
      b.y -= dy * k
    }
    push()
  }
  for (let it = 0; it < 400 && push(); it++);
}

const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`)

/**
 * Posiciones finales. `cohesion` va de 0 (solo Force Atlas) a 1 (cada comunidad muy junta y lejos del resto).
 * Con `centers` las comunidades que ya estaban a la vista conservan su sitio y solo se hacen hueco.
 */
export function arrange(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  base: Map<string, Pt>,
  opts: { cohesion: number; aspect: number; centers?: Map<number, Pt> }
): Arranged {
  const k = Math.min(1, Math.max(0, opts.cohesion))
  const linked = nodes.filter((n) => base.has(n.id))
  const groups = byCommunity(linked)
  const pos = new Map<string, Pt>()
  const centers = new Map<number, Pt>()
  const tight = smooth(k / 0.6)
  const apart = smooth(k / 0.4)
  const shrink = k > 0.6 ? 1 - ((k - 0.6) / 0.4) * 0.28 : 1
  const ids = [...groups.keys()]
  const homeOf = new Map<string, number>()
  groups.forEach((members, id) => members.forEach((n) => homeOf.set(n.id, id)))

  const inner = new Map<number, [number, number][]>()
  const between = new Map<string, number>()
  const at = new Map<string, number>()
  groups.forEach((members) => members.forEach((n, i) => at.set(n.id, i)))
  for (const e of edges) {
    const a = homeOf.get(e.a)
    const b = homeOf.get(e.b)
    if (a === undefined || b === undefined) continue
    if (a === b) {
      if (!inner.has(a)) inner.set(a, [])
      inner.get(a)!.push([at.get(e.a)!, at.get(e.b)!])
    } else between.set(pairKey(a, b), (between.get(pairKey(a, b)) || 0) + e.w)
  }

  const discs: Disc[] = []
  const offsets = new Map<number, Pt[]>()
  for (const id of ids) {
    const members = groups.get(id)!
    const pts = members.map((n) => base.get(n.id)!)
    const c = mean(pts)
    const loose = pts.map((p) => ({ x: p.x - c.x, y: p.y - c.y }))
    const close = tight > 0 ? compactOnce(base, members, loose, inner.get(id) || []) : loose
    const now = loose.map((p, i) => ({
      x: (p.x + (close[i].x - p.x) * tight) * shrink,
      y: (p.y + (close[i].y - p.y) * tight) * shrink
    }))
    offsets.set(id, now)
    discs.push({
      ...(opts.centers?.get(id) || c),
      r: Math.max(...now.map((p) => Math.hypot(p.x, p.y))) + HALO_PAD
    })
  }
  if (apart > 0 && discs.length > 1) {
    const links = [...between].map(([key, w]) => {
      const [a, b] = key.split(':').map(Number)
      return [ids.indexOf(a), ids.indexOf(b), w] as [number, number, number]
    })
    const known = !!opts.centers && ids.some((id) => opts.centers!.has(id))
    pack(discs, links, 14 + 56 * k, apart, Math.max(0.6, Math.min(2, opts.aspect)), known)
  }
  ids.forEach((id, i) => {
    centers.set(id, { x: discs[i].x, y: discs[i].y })
    groups.get(id)!.forEach((n, m) => {
      const o = offsets.get(id)![m]
      pos.set(n.id, { x: discs[i].x + o.x, y: discs[i].y + o.y })
    })
  })

  // sin comunidad pero con relaciones: junto a sus vecinas, fuera de los halos
  const alone = linked.filter((n) => !homeOf.has(n.id))
  if (alone.length) {
    const near = new Map<string, Pt[]>()
    for (const e of edges)
      for (const [me, other] of [
        [e.a, e.b],
        [e.b, e.a]
      ]) {
        const p = pos.get(other)
        if (!homeOf.has(me) && p) near.set(me, [...(near.get(me) || []), p])
      }
    const pts = alone.map((n) => {
      const b = base.get(n.id)!
      const m = near.has(n.id) ? mean(near.get(n.id)!) : b
      return { x: b.x + (m.x - b.x) * tight, y: b.y + (m.y - b.y) * tight }
    })
    for (let it = 0; it < 80; it++) {
      let moved = separate(pts, (i, j) => alone[i].r + alone[j].r + 30, SPACING * 1.4)
      if (apart > 0)
        for (const p of pts)
          for (const d of discs) {
            const dx = p.x - d.x
            const dy = p.y - d.y
            const dist = Math.hypot(dx, dy) || 1
            const lack = (d.r + 18) * apart - dist
            if (lack > 0.5) {
              p.x += (dx / dist) * lack
              p.y += (dy / dist) * lack
              moved = true
            }
          }
      if (!moved) break
    }
    alone.forEach((n, i) => pos.set(n.id, pts[i]))
  }

  // con poca cohesión los grupos se cruzan: al menos que los nodos no se tapen
  if (apart < 1) {
    const list = linked.map((n) => pos.get(n.id)!)
    for (
      let it = 0;
      it < 40 && separate(list, (i, j) => linked[i].r + linked[j].r + 10, SPACING);
      it++
    );
  }
  placeIsolated(
    nodes.filter((n) => !base.has(n.id)),
    pos
  )
  center(pos, centers)
  return { pos, centers }
}

/** Entidades sin relaciones: en filas, debajo del grafo. No forman comunidad. */
function placeIsolated(isolated: LayoutNode[], pos: Map<string, Pt>) {
  if (!isolated.length) return
  const all = [...pos.values()]
  const left = all.length ? Math.min(...all.map((p) => p.x)) : 0
  const right = all.length ? Math.max(...all.map((p) => p.x)) : 0
  const top = all.length ? Math.max(...all.map((p) => p.y)) + HALO_PAD + SPACING : 0
  const dx = SPACING * 2
  const dy = SPACING * 0.7
  const columns = Math.max(
    Math.ceil(Math.sqrt(isolated.length / 2)),
    Math.min(isolated.length, Math.floor((right - left) / dx) + 1)
  )
  isolated.forEach((n, i) => {
    const row = Math.floor(i / columns)
    const inRow = Math.min(columns, isolated.length - row * columns)
    pos.set(n.id, {
      x: (left + right) / 2 + ((i % columns) - (inRow - 1) / 2) * dx,
      y: top + row * dy
    })
  })
}

function center(pos: Map<string, Pt>, centers: Map<number, Pt>) {
  const all = [...pos.values()]
  if (!all.length) return
  const x = (Math.min(...all.map((p) => p.x)) + Math.max(...all.map((p) => p.x))) / 2
  const y = (Math.min(...all.map((p) => p.y)) + Math.max(...all.map((p) => p.y))) / 2
  all.concat([...centers.values()]).forEach((p) => {
    p.x -= x
    p.y -= y
  })
}

/** Todas las entidades en un círculo, cada comunidad en su arco. */
export function circle(nodes: LayoutNode[], edges: LayoutEdge[]): Arranged {
  const linked = new Set(edges.flatMap((e) => [e.a, e.b]))
  const ring = nodes.filter((n) => linked.has(n.id))
  const groups = byCommunity(ring)
  const inGroup = new Set([...groups.values()].flat().map((n) => n.id))
  const arcs = [...groups.values(), ...ring.filter((n) => !inGroup.has(n.id)).map((n) => [n])]
  const pos = new Map<string, Pt>()
  const centers = new Map<number, Pt>()
  // un hueco de dos puestos entre comunidad y comunidad
  const seats = ring.length + arcs.length * 2
  const radius = Math.max(170, (seats * SPACING * 0.72) / (Math.PI * 2))
  let seat = 1
  for (const members of arcs) {
    // la entidad central, en medio de su arco
    const order: LayoutNode[] = []
    members.forEach((n, i) => (i % 2 ? order.push(n) : order.unshift(n)))
    order.forEach((n) => {
      const a = (seat++ / seats) * Math.PI * 2 - Math.PI
      pos.set(n.id, { x: Math.cos(a) * radius, y: Math.sin(a) * radius })
    })
    if (members.length > 1)
      centers.set(members[0].community!, mean(members.map((n) => pos.get(n.id)!)))
    seat += 2
  }
  placeIsolated(
    nodes.filter((n) => !linked.has(n.id)),
    pos
  )
  center(pos, centers)
  return { pos, centers }
}

/** `groups` y `resolution`: el análisis con el que se agrupan los puntos y la resolución con la que se hizo. */
type Asked = {
  view: string
  groups: unknown
  resolution: number
  circular: boolean
  cohesion: number
  aspect: number
}

/** Recuerda dónde quedó cada punto: al filtrar, expandir, mover la cohesión o crecer el grafo, lo que ya se veía no salta de sitio. */
export class LayoutMemory {
  private last: {
    asked: Asked
    ids: string
    first: number
    base: Map<string, Pt>
    centers: Map<string, Pt>
  } | null = null

  place(nodes: LayoutNode[], edges: LayoutEdge[], asked: Asked): Map<string, Pt> {
    const before = this.last?.asked.view === asked.view ? this.last : null
    const ids = nodes.map((n) => n.id).join('\n')
    const same = before?.ids === ids
    const base = before && same ? before.base : basePositions(nodes, edges, before?.base)
    // una comunidad se reconoce por su entidad central: su número cambia cuando otra la adelanta en tamaño
    const names = nodes.filter((n) => n.central && n.community !== undefined)
    // conservan su sitio si cambia quién está; con otra resolución o cohesión se reparten de nuevo
    const stay =
      before?.asked.resolution === asked.resolution &&
      !(same && before.asked.groups === asked.groups)
    const centers = new Map(
      stay
        ? names.flatMap((n) => {
            const p = before.centers.get(n.id)
            return p ? [[n.community!, p] as const] : []
          })
        : []
    )
    const out = asked.circular
      ? circle(nodes, edges)
      : arrange(nodes, edges, base, { cohesion: asked.cohesion, aspect: asked.aspect, centers })
    this.last = {
      asked,
      ids,
      base,
      first: before?.first ?? nodes.length,
      centers: new Map(
        asked.circular
          ? []
          : names.flatMap((n) => {
              const p = out.centers.get(n.community!)
              return p ? [[n.id, p] as const] : []
            })
      )
    }
    return out.pos
  }

  /** Con más del doble de puntos que cuando se repartieron todos, sale mejor volver a empezar. */
  outgrown(count: number) {
    return !!this.last && count > this.last.first * 2
  }
}
