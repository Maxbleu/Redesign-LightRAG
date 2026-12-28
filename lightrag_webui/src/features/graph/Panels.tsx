/** Paneles que flotan sobre el lienzo: comunidades, tipos, vista y minimapa. */
import { Loader2, RotateCw } from 'lucide-react'
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react'
import { Button, SelectInput, Slider, Switch } from '@/components/ui'
import { fitOnScreen } from '@/lib/dom'
import { decimal, plural } from '@/lib/format'
import { useApp } from '@/lib/store'
import type { Analysis, Community, GraphStats } from '@/lib/types'
import { useGraph, useTune } from './state'
import { type TypeColor, typeName } from './types'
import type { View } from './view'

export const MODULARITY =
  'Modularidad: qué parte de las relaciones queda dentro de las comunidades, comparada con la que quedaría al azar. A partir de 0,3 los grupos son claros.'

export function CommunitiesPanel({
  analysis,
  busy,
  members,
  active,
  onPick,
  view,
  setView,
  circular
}: {
  analysis: Analysis
  /** Se están calculando otras; mientras tanto se ven las anteriores. */
  busy: boolean
  /** Entidades dibujadas de cada comunidad. */
  members?: Map<number, string[]>
  active: number | null
  onPick: (c: Community) => void
  view: View
  setView: (p: Partial<View>) => void
  circular: boolean
}) {
  const ws = useApp((s) => s.workspace)
  const { resolution, cohesion } = useTune()
  const setTune = useGraph((s) => s.setTune)
  const list = analysis.communities
  return (
    <section aria-label="Comunidades" data-over className="over communities">
      <div>
        <div className="inline between">
          <h2 className="h3">Comunidades</h2>
          <span className="inline">
            {busy && <Loader2 size={14} className="spin late" aria-label="Calculando" />}
            <span className="badge">{list.length}</span>
          </span>
        </div>
        <p className="small muted" style={{ margin: '8px 0 0' }} title={MODULARITY}>
          Louvain · modularidad {decimal(analysis.modularity, 2)}
        </p>
      </div>
      {list.length === 0 && (
        <p className="small muted" style={{ margin: 0 }}>
          Aún no hay relaciones con las que formar grupos.
        </p>
      )}
      {list.length > 0 && (
        <ul className="community-list">
          {list.map((c) => {
            const here = members?.get(c.id)?.length ?? 0
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className="community"
                  aria-pressed={active === c.id}
                  onClick={() => onPick(c)}
                  title={here < c.size ? `${here} de ${c.size} entidades en el lienzo` : undefined}
                >
                  <span className="order">{c.id}</span>
                  <span className="grow name">{c.name}</span>
                  <span className="muted count">
                    {here < c.size ? `${here}/${c.size}` : c.size}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <Slider
        id="g-res"
        label="Resolución"
        title="Más alta: más comunidades y más pequeñas. Más baja: menos y más grandes."
        value={resolution}
        min={0.4}
        max={2.4}
        step={0.1}
        format={decimal}
        onChange={(v) => setTune(ws, { resolution: v })}
      />
      <Slider
        id="g-coh"
        label="Cohesión"
        title="Cuánto se junta cada comunidad y se separa del resto. Con 0 solo cuenta la fuerza de las relaciones."
        value={cohesion}
        min={0}
        max={1}
        step={0.1}
        format={decimal}
        disabled={circular}
        onChange={(v) => setTune(ws, { cohesion: v })}
      />
      <Switch label="Mostrar halos" checked={view.halos} onChange={(v) => setView({ halos: v })} />
    </section>
  )
}

export function Legend({
  stats,
  color,
  shown
}: {
  stats: GraphStats
  color: TypeColor
  shown: number
}) {
  return (
    <section aria-label="Tipos de entidad" data-over className="over legend">
      <h2 className="h3" style={{ fontSize: 13 }}>
        Tipos de entidad
      </h2>
      <ul>
        {stats.types.map((t) => (
          <li key={t.type} title={typeName(t.type) === t.type ? undefined : t.type}>
            <span className="dot" style={{ background: color(t.type) }} />
            <span className="grow name">{typeName(t.type)}</span>
            <span className="muted">{t.n}</span>
          </li>
        ))}
      </ul>
      <p className="small muted">
        {plural(stats.entities, 'entidad', 'entidades')} ·{' '}
        {plural(stats.relations, 'relación', 'relaciones')}
        {shown < stats.entities && (
          <>
            <br />
            {shown.toLocaleString('es-ES')} en el lienzo
          </>
        )}
      </p>
    </section>
  )
}

export function Minimap({ canvas }: { canvas: RefObject<HTMLCanvasElement | null> }) {
  return (
    <div data-over className="over minimap">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Minimapa: el recuadro marca lo que se ve. Arrástralo para moverte."
      />
    </div>
  )
}

export function ViewPopover({
  view,
  setView,
  onReset,
  onClose,
  most
}: {
  view: View
  setView: (p: Partial<View>) => void
  onReset: () => void
  onClose: () => void
  most: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => fitOnScreen(ref.current), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDoc)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDoc)
    }
  }, [onClose])
  return (
    <div ref={ref} className="gr-popover view-pop" role="dialog" aria-label="Vista del grafo">
      <p className="cap">Etiquetas</p>
      <Switch
        label="Nombres de los nodos"
        checked={view.labels}
        onChange={(v) => setView({ labels: v })}
      />
      <Switch
        label="Etiquetas de las relaciones"
        desc="Siempre en las resaltadas; en el resto, a partir del 150 % de zoom."
        checked={view.edgeLabels}
        onChange={(v) => setView({ edgeLabels: v })}
      />
      <p className="cap">Nodos</p>
      <SelectInput
        label="Tamaño del nodo"
        value={view.size}
        onChange={(v) => setView({ size: v as View['size'] })}
        options={[
          { value: 'degree', label: 'Por número de relaciones' },
          { value: 'equal', label: 'Igual para todos' }
        ]}
      />
      <Slider
        id="g-min"
        label="Relaciones mínimas por nodo"
        value={Math.min(view.minDegree, most)}
        min={0}
        max={Math.max(1, most)}
        step={1}
        onChange={(v) => setView({ minDegree: v })}
      />
      <p className="cap">Interacción</p>
      <Switch
        label="Resaltar vecinos al pasar el ratón"
        checked={view.hover}
        onChange={(v) => setView({ hover: v })}
      />
      <Switch label="Minimapa y leyenda" checked={view.map} onChange={(v) => setView({ map: v })} />
      <div className="inline end">
        <Button kind="ghost" className="at-end" icon={<RotateCw size={16} />} onClick={onReset}>
          Restablecer vista
        </Button>
      </div>
    </div>
  )
}
