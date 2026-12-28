import { type RefObject, useState } from 'react'
import { ChevronDown, Expand, Maximize, Minus, Plus, SlidersHorizontal } from 'lucide-react'
import type { CanvasApi } from './Canvas'
import { ViewPopover } from './Panels'
import type { View } from './view'

export type Arrangement = 'force' | 'circular'

type Props = {
  canvas: RefObject<CanvasApi | null>
  /** Lo que se pone a pantalla completa. */
  stage: HTMLElement | null
  zoom: number
  arrangement: Arrangement
  setArrangement: (arrangement: Arrangement) => void
  view: View
  setView: (part: Partial<View>) => void
  /** Más relaciones que tiene una entidad: hasta dónde llega el filtro. */
  highestDegree: number
  onReset: () => void
}

const ZOOM_STEP = 1.4

/** Botones de arriba a la derecha: reparto, vista, zoom y pantalla completa. */
export function CanvasTools(props: Props) {
  const { canvas, stage, zoom, arrangement, setArrangement, view, setView, highestDegree } = props
  const [open, setOpen] = useState(false)
  return (
    <div className="tr" data-over>
      <div className="select prefixed ov-md">
        <label htmlFor="g-layout">Layout</label>
        <select
          id="g-layout"
          value={arrangement}
          onChange={(e) => setArrangement(e.target.value as Arrangement)}
        >
          <option value="force">Force Atlas</option>
          <option value="circular">Circular</option>
        </select>
        <span className="chev">
          <ChevronDown size={16} />
        </span>
      </div>
      <div style={{ position: 'relative' }}>
        <button
          type="button"
          className={`hbtn ${open ? 'on' : ''}`}
          aria-label="Vista del grafo"
          title="Vista del grafo"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={18} />
        </button>
        {open && (
          <ViewPopover
            view={view}
            setView={setView}
            most={Math.min(20, highestDegree)}
            onClose={() => setOpen(false)}
            onReset={props.onReset}
          />
        )}
      </div>
      <button
        type="button"
        className="hbtn"
        aria-label={`Alejar. Zoom al ${zoom} %`}
        title={`Alejar · ${zoom} %`}
        onClick={() => canvas.current?.zoomBy(1 / ZOOM_STEP)}
      >
        <Minus size={18} />
      </button>
      <button
        type="button"
        className="hbtn"
        aria-label={`Acercar. Zoom al ${zoom} %`}
        title={`Acercar · ${zoom} %`}
        onClick={() => canvas.current?.zoomBy(ZOOM_STEP)}
      >
        <Plus size={18} />
      </button>
      <button
        type="button"
        className="hbtn"
        aria-label="Ver todo el grafo"
        title="Ver todo el grafo (100 %)"
        onClick={() => canvas.current?.fit()}
      >
        <Maximize size={18} />
      </button>
      <button
        type="button"
        className="hbtn ov-md"
        aria-label="Pantalla completa"
        title="Pantalla completa"
        onClick={() => {
          if (document.fullscreenElement) document.exitFullscreen()
          else stage?.requestFullscreen?.()
        }}
      >
        <Expand size={18} />
      </button>
    </div>
  )
}
