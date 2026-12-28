/** Contorno suave de una comunidad: rodea a sus nodos con un margen, sin picos ni cortes. */
export type Pt = { x: number; y: number }

export function convexHull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (pts.length <= 2) return pts
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const half = (list: Pt[]) => {
    const out: Pt[] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return half(pts).concat(half(pts.reverse()))
}

const CORNER = 10

/** Puntos del contorno, repartidos por igual para que la curva sea redondeada. */
export function halo(nodes: Pt[], pad: number): Pt[] {
  if (!nodes.length) return []
  const around: Pt[] = []
  for (const p of convexHull(nodes))
    for (let i = 0; i < CORNER; i++) {
      const a = (i / CORNER) * Math.PI * 2
      around.push({ x: p.x + Math.cos(a) * pad, y: p.y + Math.sin(a) * pad })
    }
  const hull = convexHull(around)
  const len = hull.map((p, i) => {
    const q = hull[(i + 1) % hull.length]
    return Math.hypot(q.x - p.x, q.y - p.y)
  })
  const total = len.reduce((s, l) => s + l, 0)
  const n = Math.max(8, Math.min(28, Math.round(total / (pad * 1.6))))
  const out: Pt[] = []
  let i = 0
  let walked = 0
  for (let k = 0; k < n; k++) {
    const at = (k / n) * total
    while (i < hull.length - 1 && walked + len[i] < at) {
      walked += len[i]
      i++
    }
    const t = len[i] ? (at - walked) / len[i] : 0
    const p = hull[i]
    const q = hull[(i + 1) % hull.length]
    out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })
  }
  return out
}

/** Curva cerrada de Catmull-Rom que pasa por todos los puntos. */
export function smoothPath(
  ctx: Pick<CanvasRenderingContext2D, 'moveTo' | 'bezierCurveTo' | 'closePath' | 'beginPath'>,
  pts: Pt[]
) {
  const n = pts.length
  ctx.beginPath()
  if (n < 3) return
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const p3 = pts[(i + 2) % n]
    ctx.bezierCurveTo(
      p1.x + (p2.x - p0.x) / 6,
      p1.y + (p2.y - p0.y) / 6,
      p2.x - (p3.x - p1.x) / 6,
      p2.y - (p3.y - p1.y) / 6,
      p2.x,
      p2.y
    )
  }
  ctx.closePath()
}

export function inside(poly: Pt[], p: Pt): boolean {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}
