/** Huecos ocupados en pantalla: un nombre solo se escribe donde no tapa a otro. */
export type Box = { x: number; y: number; w: number; h: number }

const CELL = 64

export class Boxes {
  private cells = new Map<string, Box[]>()

  private each(b: Box, visit: (key: string) => boolean | void) {
    for (let cx = Math.floor(b.x / CELL); cx <= Math.floor((b.x + b.w) / CELL); cx++)
      for (let cy = Math.floor(b.y / CELL); cy <= Math.floor((b.y + b.h) / CELL); cy++)
        if (visit(`${cx}:${cy}`)) return true
    return false
  }

  add(b: Box) {
    this.each(b, (k) => {
      const c = this.cells.get(k)
      if (c) c.push(b)
      else this.cells.set(k, [b])
    })
  }

  hits(b: Box, except?: Box): boolean {
    return this.each(b, (k) =>
      (this.cells.get(k) || []).some(
        (o) =>
          o !== except && b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h
      )
    )
  }

  /** Superficie de `b` que ya está ocupada. */
  covered(b: Box, except?: Box): number {
    const seen = new Set<Box>()
    this.each(b, (k) => {
      this.cells.get(k)?.forEach((o) => {
        if (o !== except) seen.add(o)
      })
    })
    let area = 0
    seen.forEach((o) => {
      area +=
        Math.max(0, Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x)) *
        Math.max(0, Math.min(b.y + b.h, o.y + o.h) - Math.max(b.y, o.y))
    })
    return area
  }
}

/** Sitio del rótulo de una comunidad: el primer punto de su halo que se ve y está libre. Cerca del borde se corre para no salirse. */
export function tagBox(
  points: { x: number; y: number }[],
  w: number,
  h: number,
  page: Box,
  taken: Boxes
): Box | null {
  for (const p of points) {
    if (p.x < page.x || p.y < page.y || p.x > page.x + page.w || p.y > page.y + page.h) continue
    const b = {
      x: Math.max(page.x, Math.min(p.x - w / 2, page.x + page.w - w)),
      y: p.y - h / 2,
      w,
      h
    }
    if (!taken.hits(b)) return b
  }
  return null
}

type Across = 'right' | 'left'
type Along = 'top' | 'bottom'
export type Side = Across | Along | `${Along}-${Across}`

/** Caja del nombre de un nodo a cada lado de él. */
export function sideBox(side: Side, x: number, y: number, r: number, w: number, h: number): Box {
  if (side === 'right') return { x: x + r + 6, y: y - h / 2, w, h }
  if (side === 'left') return { x: x - r - 6 - w, y: y - h / 2, w, h }
  if (side === 'top') return { x: x - w / 2, y: y - r - 4 - h, w, h }
  if (side === 'bottom') return { x: x - w / 2, y: y + r + 4, w, h }
  const corner = r * 0.71 + 3
  return {
    x: side.endsWith('right') ? x + corner : x - corner - w,
    y: side.startsWith('top') ? y - corner - h : y + corner,
    w,
    h
  }
}

/** Primero hacia fuera del grupo, que es donde hay sitio; después, los demás lados y las esquinas. */
export function sidesFrom(dx: number, dy: number): Side[] {
  const across: Across[] = dx < 0 ? ['left', 'right'] : ['right', 'left']
  const along: Along[] = dy < 0 ? ['top', 'bottom'] : ['bottom', 'top']
  const straight: Side[] =
    Math.abs(dy) > Math.abs(dx) * 1.6
      ? [along[0], ...across, along[1]]
      : [across[0], along[0], across[1], along[1]]
  return [
    ...straight,
    `${along[0]}-${across[0]}`,
    `${along[1]}-${across[0]}`,
    `${along[0]}-${across[1]}`,
    `${along[1]}-${across[1]}`
  ]
}
