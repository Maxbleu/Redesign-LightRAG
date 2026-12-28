import { forwardRef, type RefObject, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useApp } from '@/lib/store'
import { type Pt } from './hulls'
import {
  type Insets,
  Scene,
  type SceneEdge,
  type SceneEvents,
  type SceneFocus,
  type SceneGroup,
  type SceneNode,
  type SceneView
} from './scene'

export type CanvasApi = {
  fit: () => void
  show: (ids: string[]) => void
  zoomBy: (factor: number) => void
}
type Props = {
  nodes: SceneNode[]
  edges: SceneEdge[]
  groups: SceneGroup[]
  positions: Map<string, Pt>
  focus: SceneFocus
  view: SceneView
  insets: Insets
  minimap: RefObject<HTMLCanvasElement | null>
  showMinimap: boolean
  label: string
  onEscape: () => void
} & SceneEvents

const STEP = 90

/** El lienzo como componente: crea la escena una vez y le pasa los cambios. */
export const Canvas = forwardRef<CanvasApi, Props>(function Canvas(
  {
    nodes,
    edges,
    groups,
    positions,
    focus,
    view,
    insets,
    minimap,
    showMinimap,
    label,
    onEscape,
    ...events
  },
  ref
) {
  const box = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const latest = useRef(events)
  latest.current = events
  const theme = useApp((s) => s.theme)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let created: Scene | null = null
    try {
      created = new Scene(box.current!, {
        onNode: (id) => latest.current.onNode(id),
        onGroup: (id) => latest.current.onGroup(id),
        onEmpty: () => latest.current.onEmpty(),
        onZoom: (z) => latest.current.onZoom(z)
      })
    } catch {
      setFailed(true)
    }
    scene.current = created
    return () => {
      created?.destroy()
      scene.current = null
    }
  }, [])
  // el orden importa: primero lo que se dibuja, después dónde va
  useEffect(() => {
    scene.current?.setView(view)
  }, [view])
  useEffect(() => {
    scene.current?.setInsets(insets)
  }, [insets])
  useEffect(() => {
    scene.current?.setData(nodes, edges, groups)
  }, [nodes, edges, groups])
  useEffect(() => {
    scene.current?.move(positions, true)
  }, [positions])
  useEffect(() => {
    scene.current?.setFocus(focus)
  }, [focus])
  useEffect(() => {
    scene.current?.readTheme()
  }, [theme])
  useEffect(() => {
    scene.current?.minimap(showMinimap ? minimap.current : null)
  }, [showMinimap, minimap])
  useImperativeHandle(
    ref,
    () => ({
      fit: () => scene.current?.fit(),
      show: (ids) => scene.current?.show(ids),
      zoomBy: (f) => scene.current?.zoomBy(f)
    }),
    []
  )

  const onKey = (e: React.KeyboardEvent) => {
    const s = scene.current
    if (!s || e.metaKey || e.ctrlKey || e.altKey) return
    const act: Record<string, () => void> = {
      ArrowLeft: () => s.panBy(-STEP, 0),
      ArrowRight: () => s.panBy(STEP, 0),
      ArrowUp: () => s.panBy(0, -STEP),
      ArrowDown: () => s.panBy(0, STEP),
      '+': () => s.zoomBy(1.4),
      '=': () => s.zoomBy(1.4),
      '-': () => s.zoomBy(1 / 1.4),
      0: () => s.fit(),
      Escape: onEscape
    }
    if (!act[e.key]) return
    e.preventDefault()
    act[e.key]()
  }
  if (failed)
    return (
      <div className="canvas-fail">
        <b>Este navegador no puede dibujar el grafo</b>
        <span className="small muted">
          Hace falta WebGL. Actívalo en los ajustes del navegador o abre la interfaz en otro.
        </span>
      </div>
    )
  return (
    <div
      ref={box}
      className="canvas"
      role="application"
      tabIndex={0}
      aria-label={label}
      onKeyDown={onKey}
    />
  )
})
