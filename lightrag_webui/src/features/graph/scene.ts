/**
 * El lienzo del grafo. Sigma dibuja nodos y relaciones con WebGL; los halos van en una capa por debajo y
 * los nombres, anillos y etiquetas en otra por encima. No sabe nada de React ni del servidor.
 */
import { createNodeBorderProgram } from '@sigma/node-border'
import Graph from 'graphology'
import Sigma from 'sigma'
import { EdgeRectangleProgram } from 'sigma/rendering'
import { type Box, Boxes, type Side, sideBox, sidesFrom, tagBox } from './boxes'
import { halo, type Pt, smoothPath } from './hulls'
import { HALO_PAD } from './layout'
import { relationKey } from './trace'

export type SceneNode = {
  id: string
  color: string
  r: number
  community?: number
  central: boolean
}
export type SceneEdge = { a: string; b: string; label: string; w: number }
export type SceneGroup = { id: number; name: string; nodes: string[] }
export type SceneTrace = { entities: Set<string>; relations: Set<string> }
export type SceneFocus = {
  selected: string | null
  community: number | null
  trace: SceneTrace | null
}
export type SceneView = { labels: boolean; edgeLabels: boolean; halos: boolean; hover: boolean }
export type Insets = { left: number; top: number; right: number; bottom: number }
export type SceneEvents = {
  onNode: (id: string) => void
  onGroup: (id: number) => void
  onEmpty: () => void
  onZoom: (percent: number) => void
}

/** Media caja que Sigma normaliza. Es fija para que añadir nodos no cambie la escala de lo que ya se ve. */
const HALF = 1000
const MAX_SCALE = 4
/** A partir de este zoom (100 % = todo el grafo a la vista) se nombran todas las relaciones que caben. */
export const EDGE_LABEL_ZOOM = 150
/** Sitio a los lados del grafo entero para los nombres que se escriben por fuera de los halos. */
const NAME_ROOM = 44
/** Escala a la que ya caben casi todos los nombres. Por debajo se elige a quién nombrar. */
const NAMES_FROM = 0.55

type Level = 'dim' | 'normal' | 'hot'
type Attrs = {
  x: number
  y: number
  size: number
  color: string
  community?: number
  central: boolean
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const channels = (c: string): number[] => {
  if (c[0] === '#') {
    const n = parseInt(c.length === 4 ? c.slice(1).replace(/./g, '$&$&') : c.slice(1, 7), 16)
    return [n >> 16, (n >> 8) & 255, n & 255]
  }
  return (c.match(/[\d.]+/g) || ['128', '128', '128']).slice(0, 3).map(Number)
}
/** `amount` de `c` sobre el fondo: transparencia sin que se vean las líneas de debajo. */
const over = (c: string, bg: string, amount: number) => {
  const a = channels(c)
  const b = channels(bg)
  return (
    '#' +
    a
      .map((v, i) =>
        Math.round(v * amount + b[i] * (1 - amount))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  )
}

const NodeProgram = createNodeBorderProgram({
  borders: [
    {
      size: { value: 1.5, mode: 'pixels' },
      color: { attribute: 'borderColor', defaultValue: '#000000' }
    },
    { size: { fill: true }, color: { attribute: 'color' } }
  ]
})

/** Líneas con grosor de pantalla: al acercarse no engordan, y al alejarse adelgazan a la vez que los nodos. */
class LineProgram extends EdgeRectangleProgram {
  setUniforms(
    params: Parameters<EdgeRectangleProgram['setUniforms']>[0],
    info: Parameters<EdgeRectangleProgram['setUniforms']>[1]
  ) {
    super.setUniforms({ ...params, sizeRatio: Math.max(1, params.sizeRatio) }, info)
  }
}
/** Sigma difumina el borde de cada línea hacia dentro: se le suma ese píxel para que mida lo que se pide. */
const feather = () => 1 / (window.devicePixelRatio || 1)

export class Scene {
  private graph = new Graph({ type: 'undirected', multi: false })
  private sigma: Sigma
  private under: HTMLCanvasElement
  private over: HTMLCanvasElement
  private mini: HTMLCanvasElement | null = null
  private miniMap: { x: number; y: number; s: number } | null = null
  private groups: SceneGroup[] = []
  private halos = new Map<number, Pt[]>()
  private pills: { id: number; x: number; y: number; w: number; h: number }[] = []
  private focus: SceneFocus = { selected: null, community: null, trace: null }
  private view: SceneView = { labels: true, edgeLabels: true, halos: true, hover: true }
  private insets: Insets = { left: 16, top: 16, right: 16, bottom: 16 }
  private hovered: string | null = null
  private near: Set<string> | null = null
  private touched = new Set<string>()
  private paint: Record<string, string> = {}
  private widths = new Map<string, number>()
  private sides = new Map<string, Side>()
  private fitted = 1
  private auto = true
  private own = false
  private frame = 0
  private observer: ResizeObserver
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private font = 'Inter, system-ui, sans-serif'
  /** La fuente puede llegar después del primer dibujo: los nombres se vuelven a medir y a escribir. */
  private onFonts = () => {
    this.widths.clear()
    this.sigma.refresh({ skipIndexation: true })
  }

  constructor(
    private box: HTMLElement,
    private events: SceneEvents
  ) {
    this.readTheme()
    this.sigma = new Sigma(this.graph, box, {
      allowInvalidContainer: true,
      renderLabels: false,
      renderEdgeLabels: false,
      zIndex: true,
      stagePadding: 0,
      minEdgeThickness: 0.6 + feather(),
      nodeProgramClasses: { entity: NodeProgram },
      defaultNodeType: 'entity',
      edgeProgramClasses: { line: LineProgram },
      defaultEdgeType: 'line',
      defaultDrawNodeHover: () => undefined,
      zoomToSizeRatioFunction: (ratio) => Math.sqrt(ratio / this.unit()),
      nodeReducer: (id, a) => this.nodeStyle(id, a as Attrs),
      edgeReducer: (id, a) => this.edgeStyle(id, a)
    })
    this.sigma.setCustomBBox({ x: [-HALF, HALF], y: [-HALF, HALF] })
    const layer = (z: string) => {
      const c = document.createElement('canvas')
      c.style.cssText = 'position:absolute;inset:0;pointer-events:none'
      c.setAttribute('aria-hidden', 'true')
      if (z === 'under') box.prepend(c)
      else box.append(c)
      return c
    }
    this.under = layer('under')
    this.over = layer('over')
    this.sigma.on('afterRender', () => this.draw())
    this.sigma.on('clickNode', (e) => this.events.onNode(e.node))
    this.sigma.on('clickStage', (e) => {
      const p = this.pillAt(e.event.x, e.event.y)
      if (p) this.events.onGroup(p)
      else this.events.onEmpty()
    })
    this.sigma.on('enterNode', (e) => this.hover(e.node))
    this.sigma.on('leaveNode', () => this.hover(null))
    this.sigma.on('moveBody', (e) => {
      box.style.cursor = this.hovered || this.pillAt(e.event.x, e.event.y) ? 'pointer' : 'grab'
    })
    this.sigma.getCamera().on('updated', () => {
      if (!this.own) this.auto = false
      this.events.onZoom(this.zoom())
    })
    this.observer = new ResizeObserver(() => {
      this.sigma.resize()
      if (this.auto) this.fit(false)
      else this.sigma.refresh()
    })
    this.observer.observe(box)
    document.fonts?.addEventListener('loadingdone', this.onFonts)
  }

  destroy() {
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    document.fonts?.removeEventListener('loadingdone', this.onFonts)
    this.minimap(null)
    this.sigma.kill()
    this.under.remove()
    this.over.remove()
  }

  // -------------------------------------------------------------------------- datos
  /** Cambia el contenido sin recrear nada. Lo que ya estaba conserva su sitio hasta que llegue `move`. */
  setData(nodes: SceneNode[], edges: SceneEdge[], groups: SceneGroup[]) {
    const g = this.graph
    const keep = new Set(nodes.map((n) => n.id))
    const links = new Map(
      edges
        .filter((e) => e.a !== e.b && keep.has(e.a) && keep.has(e.b))
        .map((e) => [relationKey(e.a, e.b), e])
    )
    const heaviest = Math.max(2, ...edges.map((e) => e.w))
    g.edges().forEach((k) => {
      if (!links.has(k)) g.dropEdge(k)
    })
    g.nodes().forEach((n) => {
      if (!keep.has(n)) g.dropNode(n)
    })
    nodes.forEach((n) => {
      const a = { size: n.r, color: n.color, community: n.community, central: n.central }
      if (g.hasNode(n.id)) g.mergeNodeAttributes(n.id, a)
      else g.addNode(n.id, { ...a, x: NaN, y: NaN })
    })
    // el grosor cuenta cuánta evidencia hay detrás: el peso de la relación
    links.forEach((e, k) => {
      const a = {
        label: e.label,
        size: 1.1 + 1.5 * (Math.log2(Math.max(1, e.w)) / Math.log2(heaviest))
      }
      if (g.hasEdge(k)) g.mergeEdgeAttributes(k, a)
      else g.addEdgeWithKey(k, e.a, e.b, a)
    })
    this.groups = groups
    if (this.hovered && !g.hasNode(this.hovered)) this.hovered = null
    this.refocus()
  }

  /** Lleva cada entidad a su sitio. Las nuevas salen de una vecina ya visible. */
  move(target: Map<string, Pt>, animate: boolean) {
    cancelAnimationFrame(this.frame)
    const g = this.graph
    const from = new Map<string, Pt>()
    const seen = g.nodes().some((n) => Number.isFinite(g.getNodeAttribute(n, 'x')))
    g.forEachNode((id, a) => {
      if (Number.isFinite(a.x)) {
        from.set(id, { x: a.x, y: -a.y })
        return
      }
      const friend = g.neighbors(id).find((m) => Number.isFinite(g.getNodeAttribute(m, 'x')))
      from.set(
        id,
        friend
          ? { x: g.getNodeAttribute(friend, 'x'), y: -g.getNodeAttribute(friend, 'y') }
          : target.get(id)!
      )
    })
    const place = (t: number) => {
      g.updateEachNodeAttributes(
        (id, a) => {
          const p = from.get(id)!
          const q = target.get(id) || p
          a.x = p.x + (q.x - p.x) * t
          a.y = -(p.y + (q.y - p.y) * t)
          return a
        },
        { attributes: ['x', 'y'] }
      )
      this.trimHalos()
    }
    if (!animate || !seen || this.motion.matches) {
      place(1)
      if (this.auto) this.fit(seen)
      return
    }
    if (this.auto) this.fit(true, target)
    const start = performance.now()
    const step = (now: number) => {
      const t = clamp((now - start) / 480, 0, 1)
      place(1 - (1 - t) ** 3)
      if (t < 1) this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  setFocus(focus: SceneFocus) {
    this.focus = focus
    this.refocus()
  }
  setView(view: SceneView) {
    this.view = view
    this.refocus()
  }
  setInsets(insets: Insets) {
    this.insets = insets
    if (this.auto) this.fit(true)
  }

  readTheme() {
    const css = getComputedStyle(this.box)
    for (const name of [
      'bg',
      'fg',
      'mfg',
      'panel',
      'mute',
      'bd',
      'ctl',
      'edge',
      'hi',
      'hit',
      'halo',
      'halos'
    ])
      this.paint[name] = css.getPropertyValue(`--${name}`).trim() || '#808080'
    this.font = css.fontFamily || this.font
    this.widths.clear()
    if (this.sigma) this.sigma.refresh({ skipIndexation: true })
  }

  // -------------------------------------------------------------------------- cámara
  /** Relación de cámara de Sigma con la que una unidad del grafo mide un píxel. */
  private unit() {
    const { width, height } = this.sigma.getDimensions()
    return Math.max(1, Math.min(width, height)) / (2 * HALF)
  }
  private scale() {
    return this.unit() / this.sigma.getCamera().ratio
  }
  /** 100 = todo el grafo ajustado a la vista. */
  zoom() {
    return Math.round((this.scale() / this.fitted) * 100)
  }

  private look(center: Pt, scale: number, animate: boolean) {
    const camera = this.sigma.getCamera()
    const state = {
      x: 0.5 + center.x / (2 * HALF),
      y: 0.5 - center.y / (2 * HALF),
      ratio: this.unit() / scale,
      angle: 0
    }
    this.own = true
    if (!animate || this.motion.matches) {
      camera.setState(state)
      this.own = false
      return
    }
    camera.animate(state, { duration: 420, easing: 'cubicInOut' }, () => {
      this.own = false
    })
  }

  private middle(): Pt {
    const s = this.sigma.getCamera().getState()
    return { x: (s.x - 0.5) * 2 * HALF, y: (0.5 - s.y) * 2 * HALF }
  }

  /** Encuadra unos puntos en la parte libre del lienzo, la que no tapan los paneles. */
  private frameFor(pts: Pt[], pad: number, most: number): { center: Pt; scale: number } {
    const { width, height } = this.sigma.getDimensions()
    const { top, bottom } = this.insets
    const room = width > 700 ? NAME_ROOM : 0
    const left = this.insets.left + room
    const right = this.insets.right + room
    const free = { w: Math.max(120, width - left - right), h: Math.max(120, height - top - bottom) }
    const x0 = Math.min(...pts.map((p) => p.x)) - pad
    const x1 = Math.max(...pts.map((p) => p.x)) + pad
    const y0 = Math.min(...pts.map((p) => p.y)) - pad
    const y1 = Math.max(...pts.map((p) => p.y)) + pad
    const scale = clamp(Math.min(free.w / (x1 - x0), free.h / (y1 - y0)), 0.01, most)
    return {
      scale,
      center: {
        x: (x0 + x1) / 2 - (left + free.w / 2 - width / 2) / scale,
        y: (y0 + y1) / 2 - (top + free.h / 2 - height / 2) / scale
      }
    }
  }

  private points(target?: Map<string, Pt>): Pt[] {
    if (target)
      return this.graph
        .nodes()
        .map((n) => target.get(n)!)
        .filter(Boolean)
    return this.graph.mapNodes((_, a) => ({ x: a.x, y: -a.y })).filter((p) => Number.isFinite(p.x))
  }

  /** Todo el grafo a la vista. Desde aquí el encuadre se mantiene solo hasta que la persona mueva el lienzo. */
  fit(animate = true, target?: Map<string, Pt>) {
    const pts = this.points(target)
    if (!pts.length) return
    const { center, scale } = this.frameFor(pts, HALO_PAD + 14, 1.3)
    this.fitted = scale
    this.auto = true
    this.sigma.setSettings({
      minCameraRatio: this.unit() / Math.max(MAX_SCALE, scale * 4),
      maxCameraRatio: this.unit() / (scale * 0.35)
    })
    this.look(center, scale, animate)
    this.events.onZoom(this.zoom())
  }

  /** Acerca el lienzo a unas entidades. Una sola se encuadra con sus vecinas, para ver su contexto. */
  show(ids: string[]) {
    const known = ids.filter((n) => this.graph.hasNode(n))
    const all = known.length === 1 ? [known[0], ...this.graph.neighbors(known[0])] : known
    const pts = all
      .map((n) => this.graph.getNodeAttributes(n))
      .filter((a) => Number.isFinite(a.x))
      .map((a) => ({ x: a.x, y: -a.y }))
    if (!pts.length) return
    const { center, scale } = this.frameFor(pts, HALO_PAD + 40, Math.max(1.3, this.fitted))
    this.auto = false
    this.look(center, scale, true)
  }

  zoomBy(factor: number) {
    const scale = clamp(
      this.scale() * factor,
      this.fitted * 0.35,
      Math.max(MAX_SCALE, this.fitted * 4)
    )
    // el centro es el de la parte libre, no el del lienzo entero
    const { width, height } = this.sigma.getDimensions()
    const { left, top, right, bottom } = this.insets
    const dx = left + (width - left - right) / 2 - width / 2
    const dy = top + (height - top - bottom) / 2 - height / 2
    const c = this.middle()
    const now = this.scale()
    this.auto = false
    this.look({ x: c.x + dx / now - dx / scale, y: c.y + dy / now - dy / scale }, scale, true)
  }

  panBy(dx: number, dy: number) {
    const c = this.middle()
    this.auto = false
    this.look({ x: c.x + dx / this.scale(), y: c.y + dy / this.scale() }, this.scale(), true)
  }

  // -------------------------------------------------------------------------- qué se resalta
  private hover(id: string | null) {
    this.hovered = id
    this.box.style.cursor = id ? 'pointer' : 'grab'
    this.refocus()
  }

  private refocus() {
    const g = this.graph
    const { trace, selected, community } = this.focus
    const pointer = this.view.hover && !trace ? this.hovered : null
    const center = pointer || (!trace && community === null ? selected : null)
    this.near = center && g.hasNode(center) ? new Set([center, ...g.neighbors(center)]) : null
    this.touched = new Set()
    trace?.relations.forEach((k) => k.split('\u0000').forEach((n) => this.touched.add(n)))
    this.sigma.refresh({ skipIndexation: true })
  }

  private level(id: string): Level {
    const { trace, selected, community } = this.focus
    if (trace)
      return trace.entities.has(id) || id === selected
        ? 'hot'
        : this.touched.has(id)
          ? 'normal'
          : 'dim'
    if (id === selected || id === this.hovered) return 'hot'
    if (this.near) return this.near.has(id) ? 'normal' : 'dim'
    if (community !== null)
      return this.graph.getNodeAttribute(id, 'community') === community ? 'normal' : 'dim'
    return 'normal'
  }

  /** hot: naranja y con nombre · normal: como siempre · dim: al fondo. En la traza, `warm` toca una entidad recuperada solo por un lado. */
  private edgeLevel(id: string): Level | 'warm' {
    const { trace, selected, community } = this.focus
    const [a, b] = this.graph.extremities(id)
    if (trace)
      return !trace.relations.has(id)
        ? 'dim'
        : trace.entities.has(a) && trace.entities.has(b)
          ? 'hot'
          : 'warm'
    if (this.near) {
      const c = this.view.hover && this.hovered ? this.hovered : selected
      return a === c || b === c ? 'hot' : 'dim'
    }
    if (community !== null)
      return this.graph.getNodeAttribute(a, 'community') === community &&
        this.graph.getNodeAttribute(b, 'community') === community
        ? 'normal'
        : 'dim'
    return 'normal'
  }

  private nodeStyle(id: string, a: Attrs) {
    const level = this.level(id)
    // los tipos sin color propio llegan como «var(--mfg)», que WebGL no entiende
    const color = a.color.startsWith('var(--') ? this.paint[a.color.slice(6, -1)] : a.color
    return {
      ...a,
      label: null,
      type: 'entity',
      hidden: !Number.isFinite(a.x),
      x: Number.isFinite(a.x) ? a.x : 0,
      y: Number.isFinite(a.y) ? a.y : 0,
      color: level === 'dim' ? over(color, this.paint.bg, 0.55) : color,
      borderColor: this.paint.bg,
      zIndex: level === 'hot' ? 2 : level === 'normal' ? 1 : 0
    }
  }

  private edgeStyle(id: string, a: Record<string, any>) {
    const { edge, hi, bg } = this.paint
    const level = this.edgeLevel(id)
    if (level === 'hot')
      return {
        ...a,
        label: null,
        color: hi,
        size: Math.max(this.focus.trace ? 2.6 : 2, a.size) + feather(),
        zIndex: 3
      }
    if (level === 'warm')
      return { ...a, label: null, color: over(hi, bg, 0.55), size: 1.2 + feather(), zIndex: 2 }
    return {
      ...a,
      label: null,
      color: over(edge, bg, level === 'dim' ? 0.28 : 0.5),
      size: a.size + feather(),
      zIndex: level === 'dim' ? 0 : 1
    }
  }

  // -------------------------------------------------------------------------- dibujo
  private trimHalos() {
    this.halos.clear()
    for (const c of this.groups) {
      const pts = c.nodes
        .filter((n) => this.graph.hasNode(n))
        .map((n) => this.graph.getNodeAttributes(n))
        .filter((a) => Number.isFinite(a.x))
        .map((a) => ({ x: a.x, y: -a.y }))
      if (pts.length > 1) this.halos.set(c.id, halo(pts, HALO_PAD))
    }
  }

  private context(c: HTMLCanvasElement, width: number, height: number) {
    const dpr = window.devicePixelRatio || 1
    if (c.width !== Math.round(width * dpr) || c.height !== Math.round(height * dpr)) {
      c.width = Math.round(width * dpr)
      c.height = Math.round(height * dpr)
      c.style.width = `${width}px`
      c.style.height = `${height}px`
    }
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    return ctx
  }

  private measure(ctx: CanvasRenderingContext2D, text: string) {
    const key = `${ctx.font}|${text}`
    let w = this.widths.get(key)
    if (w === undefined) {
      w = ctx.measureText(text).width
      this.widths.set(key, w)
    }
    return w
  }

  /** Texto con un borde del color del fondo, para que se lea por encima de las líneas. */
  private write(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    color: string,
    alpha = 1
  ) {
    ctx.globalAlpha = alpha
    ctx.lineJoin = 'round'
    ctx.lineWidth = 3.5
    ctx.strokeStyle = this.paint.bg
    ctx.strokeText(text, x, y)
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
    ctx.globalAlpha = 1
  }

  /** Los paneles que flotan sobre el lienzo: ahí debajo no se escribe nada. */
  private covers(): Box[] {
    const o = this.box.getBoundingClientRect()
    return [...(this.box.parentElement?.querySelectorAll('[data-over]') || [])]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height)
      .map((r) => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }))
  }

  private draw() {
    const { width, height } = this.sigma.getDimensions()
    const scale = this.scale()
    const c = this.middle()
    const at = (p: Pt): Pt => ({
      x: width / 2 + (p.x - c.x) * scale,
      y: height / 2 + (p.y - c.y) * scale
    })
    const taken = new Boxes()
    this.covers().forEach((b) => taken.add(b))
    this.drawHalos(this.context(this.under, width, height), at)
    const ctx = this.context(this.over, width, height)
    const spots = new Map<string, Pt & { r: number; level: Level }>()
    const grow = Math.sqrt(scale)
    this.graph.forEachNode((id, a) => {
      if (!Number.isFinite(a.x)) return
      const p = at({ x: a.x, y: -a.y })
      if (p.x < -160 || p.y < -40 || p.x > width + 160 || p.y > height + 40) return
      spots.set(id, { ...p, r: a.size * grow, level: this.level(id) })
    })
    const page = { x: 4, y: 4, w: width - 8, h: height - 8 }
    this.drawPills(ctx, at, taken, page)
    this.drawRings(ctx, spots)
    this.drawNames(ctx, spots, taken, at, page, scale)
    this.drawRelations(ctx, spots, taken)
    this.drawMinimap(width, height, scale, c)
  }

  private drawHalos(ctx: CanvasRenderingContext2D, at: (p: Pt) => Pt) {
    if (!this.view.halos) return
    this.halos.forEach((pts, id) => {
      const on = this.focus.community === id
      smoothPath(ctx, pts.map(at))
      ctx.fillStyle = this.paint.halo
      ctx.fill()
      ctx.setLineDash([5, 6])
      ctx.lineWidth = on ? 2 : 1.4
      ctx.strokeStyle = on ? this.paint.mfg : this.paint.halos
      ctx.stroke()
      ctx.setLineDash([])
    })
  }

  /** El número y el nombre de cada comunidad van encima de su halo; si ahí choca con otro, debajo. */
  private drawPills(ctx: CanvasRenderingContext2D, at: (p: Pt) => Pt, taken: Boxes, page: Box) {
    this.pills = []
    if (!this.view.halos) return
    ctx.font = `600 12px ${this.font}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const order = [...this.groups].sort(
      (a, b) => Number(b.id === this.focus.community) - Number(a.id === this.focus.community)
    )
    for (const c of order) {
      const pts = this.halos.get(c.id)
      if (!pts) continue
      const top = pts.reduce((a, b) => (b.y < a.y ? b : a))
      const bottom = pts.reduce((a, b) => (b.y > a.y ? b : a))
      const text = `${c.id} · ${c.name.length > 26 ? `${c.name.slice(0, 25)}…` : c.name}`
      const w = this.measure(ctx, text) + 20
      const box = tagBox([at(top), at(bottom)], w, 22, page, taken)
      if (!box) continue
      // el nombre de un nodo respeta un poco de aire alrededor del rótulo
      taken.add({ x: box.x - 4, y: box.y - 2, w: w + 8, h: 26 })
      this.pills.push({ id: c.id, ...box })
      const on = this.focus.community === c.id
      ctx.beginPath()
      ctx.roundRect(box.x, box.y, w, 22, 6)
      ctx.fillStyle = on ? this.paint.mute : this.paint.panel
      ctx.fill()
      ctx.lineWidth = 1
      ctx.strokeStyle = on ? this.paint.ctl : this.paint.bd
      ctx.stroke()
      ctx.fillStyle = this.paint.fg
      ctx.fillText(text, box.x + w / 2, box.y + 11.5)
    }
  }

  private drawRings(
    ctx: CanvasRenderingContext2D,
    spots: Map<string, Pt & { r: number; level: Level }>
  ) {
    const ring = (p: Pt, r: number, width: number, color: string, dash: number[] = []) => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
      ctx.setLineDash(dash)
      ctx.lineWidth = width
      ctx.strokeStyle = color
      ctx.stroke()
      ctx.setLineDash([])
    }
    this.focus.trace?.entities.forEach((id) => {
      const p = spots.get(id)
      if (p) ring(p, p.r, 3, this.paint.hi)
    })
    const sel = this.focus.selected && spots.get(this.focus.selected)
    if (sel) {
      ring(sel, sel.r, 3, this.paint.hi)
      ring(sel, sel.r + 7, 2, this.paint.hi, [3, 3])
    }
    const hov = this.hovered && this.hovered !== this.focus.selected && spots.get(this.hovered)
    if (hov) ring(hov, hov.r + 1, 2, this.paint.fg)
  }

  private drawNames(
    ctx: CanvasRenderingContext2D,
    spots: Map<string, Pt & { r: number; level: Level }>,
    taken: Boxes,
    at: (p: Pt) => Pt,
    page: Box,
    scale: number
  ) {
    const own = new Map<string, { x: number; y: number; w: number; h: number }>()
    spots.forEach((p, id) => {
      const b = { x: p.x - p.r, y: p.y - p.r, w: p.r * 2, h: p.r * 2 }
      own.set(id, b)
      taken.add(b)
    })
    const middles = new Map<number, Pt>()
    this.halos.forEach((pts, id) =>
      middles.set(
        id,
        at({
          x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
          y: pts.reduce((s, p) => s + p.y, 0) / pts.length
        })
      )
    )
    const rank = (id: string, p: { r: number; level: Level }) =>
      (id === this.hovered
        ? 9
        : id === this.focus.selected
          ? 8
          : p.level === 'hot'
            ? 7
            : p.level === 'normal'
              ? 3
              : 0) +
      (this.graph.getNodeAttribute(id, 'central') ? 2 : 0) +
      p.r / 100
    const order = [...spots].map(([id, p]) => ({ id, p, n: rank(id, p) })).sort((a, b) => b.n - a.n)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (const { id, p, n } of order) {
      const forced = n >= 7
      const central = this.graph.getNodeAttribute(id, 'central')
      // en un grafo grande y alejado solo se nombran las entidades centrales y las muy conectadas
      if (!forced && (!this.view.labels || (!central && p.r < 6 && scale < NAMES_FROM))) continue
      const strong = forced || central
      ctx.font = `${strong ? 700 : 500} ${central ? 13 : strong ? 12.5 : 11.5}px ${this.font}`
      const text = id.length > 34 ? `${id.slice(0, 33)}…` : id
      const w = this.measure(ctx, text)
      const m = middles.get(this.graph.getNodeAttribute(id, 'community'))
      const wanted = m ? sidesFrom(p.x - m.x, p.y - m.y) : sidesFrom(1, 0)
      const last = this.sides.get(id)
      // el mismo lado que en el dibujo anterior, si sigue libre: así los nombres no saltan al mover el lienzo
      const sides = last ? [last, ...wanted.filter((s) => s !== last)] : wanted
      const extra = id === this.focus.selected ? 8 : p.level === 'hot' ? 2 : 0
      const place = (s: Side) => sideBox(s, p.x, p.y, p.r + extra, w, 15)
      const fits = (b: Box) =>
        b.x >= page.x &&
        b.y >= page.y &&
        b.x + b.w <= page.x + page.w &&
        b.y + b.h <= page.y + page.h
      let side = sides.find((s) => {
        const b = place(s)
        return fits(b) && !taken.hits(b, own.get(id))
      })
      if (!side) {
        // la entidad central y lo resaltado llevan siempre su nombre: va donde menos estorbe
        if (!strong || p.x < 0 || p.y < 0 || p.x > page.w || p.y > page.h) continue
        const cost = (s: Side) => {
          const b = place(s)
          return taken.covered(b, own.get(id)) + (fits(b) ? 0 : 1e4)
        }
        side = wanted.reduce((best, s) => (cost(s) < cost(best) ? s : best))
      }
      this.sides.set(id, side)
      const box = place(side)
      taken.add(box)
      this.write(
        ctx,
        text,
        box.x,
        box.y + 8,
        strong && p.level !== 'dim' ? this.paint.fg : this.paint.mfg,
        p.level === 'dim' ? 0.75 : 1
      )
    }
  }

  private drawRelations(
    ctx: CanvasRenderingContext2D,
    spots: Map<string, Pt & { r: number; level: Level }>,
    taken: Boxes
  ) {
    if (!this.view.edgeLabels) return
    const all = this.zoom() >= EDGE_LABEL_ZOOM
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const list: { a: Pt & { r: number }; b: Pt & { r: number }; text: string; hot: boolean }[] = []
    this.graph.forEachEdge((id, attr, s, t) => {
      const level = this.edgeLevel(id)
      if (!attr.label || (level !== 'hot' && !(all && level === 'normal'))) return
      const a = spots.get(s)
      const b = spots.get(t)
      if (a && b) list.push({ a, b, text: attr.label, hot: level === 'hot' })
    })
    list.sort((x, y) => Number(y.hot) - Number(x.hot))
    for (const { a, b, text, hot } of list) {
      ctx.font = `${hot ? 600 : 500} ${hot ? 11.5 : 11}px ${this.font}`
      const w = this.measure(ctx, text)
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy)
      if (d < w + a.r + b.r + 18) continue
      let angle = Math.atan2(dy, dx)
      if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI
      const reach = {
        w: Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * 13,
        h: Math.abs(Math.sin(angle)) * w + Math.abs(Math.cos(angle)) * 13
      }
      for (const t of [0.5, 0.36, 0.64]) {
        const x = a.x + dx * t
        const y = a.y + dy * t
        const box = { x: x - reach.w / 2, y: y - reach.h / 2, w: reach.w, h: reach.h }
        if (taken.hits(box)) continue
        taken.add(box)
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(angle)
        this.write(ctx, text, 0, 0, hot ? this.paint.hit : this.paint.mfg)
        ctx.restore()
        break
      }
    }
  }

  private pillAt(x: number, y: number) {
    return this.pills.find((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h)?.id
  }

  // -------------------------------------------------------------------------- minimapa
  minimap(canvas: HTMLCanvasElement | null) {
    this.mini?.removeEventListener('pointerdown', this.onMini)
    this.mini?.removeEventListener('pointermove', this.onMini)
    this.mini = canvas
    canvas?.addEventListener('pointerdown', this.onMini)
    canvas?.addEventListener('pointermove', this.onMini)
    if (canvas) this.sigma.refresh({ skipIndexation: true })
  }

  /** Pulsar o arrastrar en el minimapa lleva la vista a ese punto. */
  private onMini = (e: PointerEvent) => {
    if (!this.miniMap || !this.mini || (e.type === 'pointermove' && !(e.buttons & 1))) return
    if (e.type === 'pointerdown') this.mini.setPointerCapture(e.pointerId)
    const r = this.mini.getBoundingClientRect()
    this.auto = false
    this.look(
      {
        x: (e.clientX - r.left - this.miniMap.x) / this.miniMap.s,
        y: (e.clientY - r.top - this.miniMap.y) / this.miniMap.s
      },
      this.scale(),
      false
    )
  }

  private drawMinimap(width: number, height: number, scale: number, c: Pt) {
    if (!this.mini) return
    const W = this.mini.clientWidth
    const H = this.mini.clientHeight
    const pts = this.points()
    if (!W || !H || !pts.length) return
    const x0 = Math.min(...pts.map((p) => p.x)) - HALO_PAD
    const x1 = Math.max(...pts.map((p) => p.x)) + HALO_PAD
    const y0 = Math.min(...pts.map((p) => p.y)) - HALO_PAD
    const y1 = Math.max(...pts.map((p) => p.y)) + HALO_PAD
    const s = Math.min((W - 28) / (x1 - x0), (H - 20) / (y1 - y0))
    const o = { x: W / 2 - ((x0 + x1) / 2) * s, y: H / 2 - ((y0 + y1) / 2) * s, s }
    this.miniMap = o
    const ctx = this.context(this.mini, W, H)
    ctx.fillStyle = this.paint.mfg
    const r = pts.length > 400 ? 1 : pts.length > 120 ? 1.5 : 2
    ctx.beginPath()
    pts.forEach((p) => {
      ctx.moveTo(o.x + p.x * s + r, o.y + p.y * s)
      ctx.arc(o.x + p.x * s, o.y + p.y * s, r, 0, Math.PI * 2)
    })
    ctx.fill()
    // lo que se ve ahora, recortado al minimapa
    const left = clamp(o.x + (c.x - width / 2 / scale) * s, 1, W - 1)
    const right = clamp(o.x + (c.x + width / 2 / scale) * s, 1, W - 1)
    const top = clamp(o.y + (c.y - height / 2 / scale) * s, 1, H - 1)
    const bottom = clamp(o.y + (c.y + height / 2 / scale) * s, 1, H - 1)
    ctx.strokeStyle = this.paint.hi
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(left, top, Math.max(2, right - left), Math.max(2, bottom - top), 2)
    ctx.stroke()
  }
}
