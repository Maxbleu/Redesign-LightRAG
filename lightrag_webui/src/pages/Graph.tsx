import { CircleDashed, Filter, Loader2, RotateCw } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Callout, ConfirmDialog } from '@/components/ui'
import { AskForm } from '@/features/graph/AskForm'
import { CommunityAside, EntityAside, SummaryAside } from '@/features/graph/Aside'
import {
  buildScene,
  degreesOf,
  nearestCommunities,
  neighboursOf
} from '@/features/graph/buildScene'
import { Canvas, type CanvasApi } from '@/features/graph/Canvas'
import { type Arrangement, CanvasTools } from '@/features/graph/CanvasTools'
import { EditDialog, MergeDialog } from '@/features/graph/Dialogs'
import { EmptyGraph } from '@/features/graph/EmptyGraph'
import { LayoutMemory } from '@/features/graph/layout'
import { CommunitiesPanel, Legend, Minimap } from '@/features/graph/Panels'
import {
  traceOf,
  useAnalysis,
  useGraph,
  useGraphWatch,
  useTune,
  useTypes
} from '@/features/graph/state'
import { relationKey } from '@/features/graph/trace'
import { useGraphData } from '@/features/graph/useGraphData'
import { DEFAULT_VIEW, loadView, saveView, type View } from '@/features/graph/view'
import { lightrag } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { toast, useApp } from '@/lib/store'
import type { Community, SetupStatus } from '@/lib/types'
import { useMedia } from '@/lib/useMedia'

/** Un número de la dirección, dentro de sus límites. */
const count = (value: string | null, fallback: number, min: number, max: number) => {
  const n = Math.round(Number(value))
  return value && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Lo que tarda el lienzo en tener dibujado lo que acaba de llegar. */
const DRAWN = 60

export default function GraphPage({ setup }: { setup: SetupStatus | null }) {
  const [params, setParams] = useSearchParams()
  const ws = useApp((s) => s.workspace)
  const setSearchOpen = useApp((s) => s.setSearchOpen)
  const { analysis, byEntity, ready: grouped, error: groupError } = useAnalysis()
  const { stats, color, types } = useTypes()
  const { cohesion } = useTune()
  const savedTrace = useGraph((s) => s.trace)
  const setTrace = useGraph((s) => s.setTrace)
  const trace = savedTrace?.ws === ws ? savedTrace.data : null

  const root = params.get('label') || '*'
  const depth = count(params.get('depth'), 3, 1, 10)
  const most = count(params.get('max'), 1000, 1, 100000)
  const { key, graph, entities, error, retry, refill, bring } = useGraphData({ root, depth, most })

  const [picked, setPicked] = useState<string | null>(null)
  const [community, setCommunity] = useState<number | null>(null)
  const [view, setViewState] = useState<View>(loadView)
  const [panelOpen, setPanelOpen] = useState(false)
  const [arrangement, setArrangement] = useState<Arrangement>('force')
  const [zoom, setZoom] = useState(100)
  const [asking, setAsking] = useState(false)
  const [bringing, setBringing] = useState(false)
  const [dialog, setDialog] = useState<'edit' | 'merge' | 'delete' | null>(null)
  const [mergeWith, setMergeWith] = useState<string | null>(null)
  const canvas = useRef<CanvasApi>(null)
  const minimap = useRef<HTMLCanvasElement>(null)
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  const wide = useMedia('(min-width: 1001px)')

  const [seenIn, setSeenIn] = useState(ws)
  if (seenIn !== ws) {
    // lo elegido era de otro grafo
    setSeenIn(ws)
    setPicked(null)
    setCommunity(null)
  }
  const selected = picked && entities.has(picked) ? picked : null // pueden borrarla desde fuera

  const setView = useCallback((part: Partial<View>) => {
    setViewState((now) => {
      const next = { ...now, ...part }
      saveView(next)
      return next
    })
  }, [])

  // ---------------------------------------------------------------- qué se dibuja y dónde
  const loadedDegrees = useMemo(() => degreesOf(graph), [graph])
  const degreeOf = useCallback(
    (id: string) => Math.max(analysis?.degrees[id] || 0, loadedDegrees.get(id) || 0),
    [analysis, loadedDegrees]
  )
  const { minDegree, size } = view
  const keep = useMemo(() => new Set([selected, ...(trace?.entities || [])]), [selected, trace])
  const scene = useMemo(() => {
    if (!graph || (!analysis && !groupError)) return null
    return buildScene(graph, {
      analysis,
      byEntity,
      color,
      degreeOf,
      view: { minDegree, size },
      keep
    })
  }, [graph, groupError, analysis, byEntity, color, degreeOf, minDegree, size, keep])

  const [arrangeId, setArrangeId] = useState(0)
  const rearrange = () => setArrangeId((n) => n + 1)
  const [memory] = useState(() => new LayoutMemory())
  const positions = useMemo(() => {
    if (!scene) return null
    const aspect = stage
      ? Math.max(
          0.6,
          (stage.clientWidth - (wide ? 300 : 32)) / Math.max(200, stage.clientHeight - 200)
        )
      : 1.25
    return memory.place(scene.nodes, scene.edges, {
      view: `${key}|${arrangeId}`,
      groups: analysis,
      resolution: analysis?.resolution ?? 0,
      circular: arrangement === 'circular',
      cohesion,
      aspect
    })
    // el tamaño del lienzo solo cuenta al colocar: cambiarlo no recoloca el grafo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, cohesion, arrangement, arrangeId])

  // lo que entra por la ingesta, n8n o la API aparece solo, y lo que se borra desaparece
  useGraphWatch({
    nodes: entities.size,
    paused: !!dialog || bringing || asking,
    reload: async () => {
      const now = await lightrag.graphs(root, depth, most)
      if (memory.outgrown(now.nodes.length)) rearrange()
      await refill(now.nodes.map((n) => n.id))
    }
  })

  const focus = useMemo(
    () => ({
      selected,
      community,
      trace: trace && {
        entities: new Set(trace.entities),
        relations: new Set(trace.relations.map(([a, b]) => relationKey(a, b)))
      }
    }),
    [selected, community, trace]
  )
  const insets = useMemo(
    () => ({
      left: wide && analysis ? 280 : 12,
      top: wide ? 72 : 64,
      right: 12,
      bottom: trace ? 116 : 92
    }),
    [wide, analysis, trace]
  )

  // ---------------------------------------------------------------- elegir
  const pick = useCallback((id: string | null) => {
    setPicked(id)
    setCommunity(null)
  }, [])
  const clear = useCallback(() => pick(null), [pick])
  const pickAndShow = (id: string) => {
    pick(id)
    canvas.current?.show([id])
  }
  const pickCommunity = useCallback((chosen: Community) => {
    setPicked(null)
    setCommunity(chosen.id)
    setPanelOpen(false)
    canvas.current?.show(chosen.nodes)
  }, [])
  const showSoon = (names: string[]) => setTimeout(() => canvas.current?.show(names), DRAWN)

  // entidad pedida por la dirección (desde la búsqueda, la consulta o un enlace guardado)
  const wanted = params.get('focus')
  const wantedTo = params.get('to')
  useEffect(() => {
    if (!wanted || !graph) return
    const names = [wanted, ...(wantedTo ? [wantedTo] : [])]
    const forget = () =>
      setParams(
        (now) => {
          now.delete('focus')
          now.delete('to')
          return now
        },
        { replace: true }
      )
    const done = () => {
      pick(wanted)
      showSoon(names)
      forget()
    }
    if (names.every((name) => entities.has(name))) {
      done()
      return
    }
    let alive = true
    lightrag
      .graphs(wanted, 1, 60)
      .then((around) => bring([...names, ...around.nodes.map((n) => n.id)]))
      .then(() => alive && done())
      .catch((e) => {
        if (!alive) return
        toast({ kind: 'err', title: `No se pudo abrir «${wanted}»`, text: errText(e) })
        forget()
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, wantedTo, graph])

  // la traza puede venir de la consulta y tocar entidades que aquí no estaban
  const drawn = useRef<unknown>(null)
  useEffect(() => {
    if (!trace || !graph || drawn.current === trace) return
    drawn.current = trace
    bring(trace.entities)
      .catch(() => 0)
      .then(() => {
        if (!params.get('focus')) showSoon(trace.entities)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trace, graph, bring])

  // ---------------------------------------------------------------- acciones
  /** Con los ajustes de consulta del workspace: la misma traza que se verá en Consulta y que reciben las llamadas a la API. */
  const ask = async (question: string, mode: string) => {
    setAsking(true)
    try {
      const found = traceOf(question, mode, await lightrag.queryData({ query: question, mode }))
      if (found.entities.length || found.relations.length) {
        clear()
        setTrace(ws, found)
      } else {
        setTrace(ws, null)
        toast({
          kind: 'info',
          title: 'La pregunta no encuentra nada en el grafo',
          text: 'Prueba con otras palabras o con otro modo.'
        })
      }
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo consultar', text: errText(e) })
    } finally {
      setAsking(false)
    }
  }

  const bringWith = async (names: () => Promise<string[]> | string[], failure: string) => {
    setBringing(true)
    try {
      return await bring(await names())
    } catch (e) {
      toast({ kind: 'err', title: failure, text: errText(e) })
    } finally {
      setBringing(false)
    }
  }
  const expand = async (id: string) => {
    const around = async () => (await lightrag.graphs(id, 1, 200)).nodes.map((n) => n.id)
    const added = await bringWith(around, 'No se pudieron cargar los vecinos')
    if (added === undefined) return
    toast(
      added
        ? {
            kind: 'ok',
            title: `${plural(added, 'entidad añadida', 'entidades añadidas')} al lienzo`
          }
        : { kind: 'info', title: 'Todas sus vecinas están ya en el lienzo' }
    )
  }

  /** Tras editar: se recarga lo visible, los contadores y las comunidades, sin recolocar el resto. */
  const edited = async (name: string | null, gone: string[]) => {
    try {
      await refill(name ? [name] : [], gone)
    } catch {
      retry()
    }
    pick(name)
    useGraph.getState().touch()
  }

  const remove = async (id: string) => {
    try {
      await lightrag.deleteEntity(id)
      toast({ kind: 'ok', title: `«${id}» eliminada` })
      await edited(null, [id])
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo eliminar', text: errText(e) })
    }
  }

  // ---------------------------------------------------------------- lo elegido
  const node = selected ? entities.get(selected) : undefined
  const group = analysis?.communities.find((c) => c.id === community)
  const neighbours = useMemo(
    () => (graph && selected ? neighboursOf(graph, entities, selected) : []),
    [graph, entities, selected]
  )
  const near = useMemo(
    () => (graph && group ? nearestCommunities(graph, byEntity, group) : []),
    [graph, byEntity, group]
  )
  const highestDegree = useMemo(
    () => Math.max(0, ...[...entities.keys()].map(degreeOf)),
    [entities, degreeOf]
  )
  const everyone = useMemo(
    () => (analysis ? Object.keys(analysis.degrees) : [...entities.keys()]),
    [analysis, entities]
  )

  const everything = root === '*'
  if (graph?.nodes.length === 0 && (stats ? stats.entities === 0 : everything)) {
    const created = () => {
      useGraph.getState().touch()
      retry()
    }
    return <EmptyGraph setup={setup} onCreated={created} />
  }

  /** El servidor no da más nodos que estos en cada vista. */
  const cap = stats?.max_nodes ? Math.min(most, stats.max_nodes) : most
  const title = everything
    ? `Todo el grafo · máx. ${cap}`
    : `Desde «${root}» · ${plural(depth, 'salto', 'saltos')} · máx. ${cap}`
  const partial = everything && !!graph && !!stats && graph.nodes.length < stats.entities
  const communities = analysis && (
    <CommunitiesPanel
      analysis={analysis}
      busy={!grouped}
      members={scene?.members}
      active={community ?? (selected ? byEntity.get(selected)?.id : null) ?? null}
      onPick={pickCommunity}
      view={view}
      setView={setView}
      circular={arrangement === 'circular'}
    />
  )

  return (
    <div className="gr-body">
      <div ref={setStage} className="stage">
        {scene && positions && scene.nodes.length > 0 && (
          <Canvas
            ref={canvas}
            nodes={scene.nodes}
            edges={scene.edges}
            groups={scene.groups}
            positions={positions}
            focus={focus}
            view={view}
            insets={insets}
            minimap={minimap}
            showMinimap={view.map && wide}
            onNode={pick}
            onGroup={(id) => {
              const chosen = analysis?.communities.find((c) => c.id === id)
              if (chosen) pickCommunity(chosen)
            }}
            onEmpty={clear}
            onZoom={setZoom}
            onEscape={clear}
            label={`Grafo de ${ws}: ${plural(scene.nodes.length, 'entidad', 'entidades')}, ${plural(scene.edges.length, 'relación', 'relaciones')} y ${plural(scene.groups.length, 'comunidad', 'comunidades')}. Flechas para moverte, más y menos para el zoom, cero para verlo entero.`}
          />
        )}
        {!error && !scene && (
          <div className="stage-note floating inline">
            <Loader2 size={16} className="spin" />
            Cargando el grafo…
          </div>
        )}
        {error && (
          <StageNote
            failed
            title="No se pudo cargar el grafo"
            action={
              <Button kind="out" icon={<RotateCw size={16} />} onClick={retry}>
                Reintentar
              </Button>
            }
          >
            {error}
          </StageNote>
        )}
        {scene?.nodes.length === 0 && !error && (
          <StageNote
            title="Nada que enseñar con estos filtros"
            action={
              <Button
                kind="out"
                onClick={() => {
                  setView({ minDegree: 0 })
                  setParams({})
                }}
              >
                Ver todo el grafo
              </Button>
            }
          >
            {view.minDegree
              ? 'Baja las relaciones mínimas por nodo en «Vista del grafo».'
              : `No hay ninguna entidad llamada «${root}».`}
          </StageNote>
        )}

        <div className="tl" data-over>
          <button
            type="button"
            className="btn out on-stage"
            aria-label={`${title}. Cambiar qué parte del grafo se ve`}
            title="Cambiar qué parte del grafo se ve"
            onClick={() => {
              setSearchOpen(true)
              document.getElementById('gr-search')?.focus()
            }}
          >
            <Filter size={16} />
            <span className="ov-md clip">{title}</span>
          </button>
          {!wide && communities && (
            <button
              type="button"
              className={`hbtn ${panelOpen ? 'on' : ''}`}
              aria-label="Comunidades"
              title="Comunidades"
              aria-expanded={panelOpen}
              onClick={() => setPanelOpen(!panelOpen)}
            >
              <CircleDashed size={18} />
            </button>
          )}
        </div>
        <CanvasTools
          canvas={canvas}
          stage={stage}
          zoom={zoom}
          arrangement={arrangement}
          setArrangement={setArrangement}
          view={view}
          setView={setView}
          highestDegree={highestDegree}
          onReset={() => {
            setView(DEFAULT_VIEW)
            setArrangement('force')
            rearrange()
            canvas.current?.fit()
          }}
        />

        {wide ? (
          <div className="left-rail">
            {communities}
            {view.map && stats && stats.types.length > 0 && (
              <Legend stats={stats} color={color} shown={scene?.nodes.length ?? stats.entities} />
            )}
          </div>
        ) : (
          panelOpen && (
            <div className="left-pop" data-over>
              {communities}
            </div>
          )
        )}

        <AskForm
          trace={trace}
          busy={asking}
          drawn={scene?.nodes.length ?? 0}
          onAsk={ask}
          onClear={() => {
            setTrace(ws, null)
            canvas.current?.fit()
          }}
        />
        {view.map && wide && <Minimap canvas={minimap} />}
      </div>

      <aside
        className="graph-aside"
        aria-label={
          node ? 'Entidad seleccionada' : group ? 'Comunidad seleccionada' : 'Resumen del grafo'
        }
      >
        {node ? (
          <EntityAside
            key={node.id}
            node={node}
            community={byEntity.get(node.id)}
            neighbours={neighbours}
            degree={degreeOf(node.id)}
            color={color}
            expanding={bringing}
            onClose={clear}
            onPick={pickAndShow}
            onCommunity={pickCommunity}
            onExpand={() => expand(node.id)}
            onEdit={() => setDialog('edit')}
            onMerge={() => {
              setMergeWith(null)
              setDialog('merge')
            }}
            onDelete={() => setDialog('delete')}
          />
        ) : group ? (
          <CommunityAside
            key={group.id}
            community={group}
            shown={scene?.members.get(group.id)?.length ?? 0}
            near={near}
            color={color}
            analysis={analysis!}
            bringing={bringing}
            onClose={clear}
            members={group.nodes
              .filter((id) => entities.has(id))
              .map((id) => ({ id, type: entities.get(id)!.properties.entity_type }))}
            onPick={pickAndShow}
            onCommunity={pickCommunity}
            onCenter={() => canvas.current?.show(group.nodes)}
            onBring={() => bringWith(() => group.nodes, 'No se pudieron traer')}
          />
        ) : (
          <SummaryAside
            stats={stats}
            analysis={analysis}
            nodes={scene?.nodes.length || 0}
            edges={scene?.edges.length || 0}
            note={
              partial ? (
                <Callout title={`Se ven las ${graph.nodes.length} con más relaciones`}>
                  {most > cap
                    ? `El servidor limita cada vista a ${cap} nodos (MAX_GRAPH_NODES).`
                    : 'Sube el máximo de nodos o parte de una entidad con el botón de arriba a la izquierda.'}
                </Callout>
              ) : groupError ? (
                <Callout kind="err" title="No se pudieron calcular las comunidades">
                  {groupError}
                </Callout>
              ) : null
            }
          />
        )}
      </aside>

      {node && (
        <>
          <EditDialog
            open={dialog === 'edit'}
            onClose={() => setDialog(null)}
            node={node}
            degree={degreeOf(node.id)}
            types={types}
            onSaved={(name) => edited(name, name === node.id ? [] : [node.id])}
            onMerge={(other) => {
              setMergeWith(other)
              setDialog('merge')
            }}
          />
          <MergeDialog
            open={dialog === 'merge'}
            onClose={() => setDialog(null)}
            base={node.id}
            first={mergeWith}
            everyone={everyone}
            onMerged={(name) => edited(name, [])}
          />
          <ConfirmDialog
            open={dialog === 'delete'}
            onClose={() => setDialog(null)}
            title={`Eliminar «${node.id}»`}
            word={node.id}
            action="Eliminar entidad"
            text={
              <>
                Se{' '}
                {degreeOf(node.id) === 1
                  ? 'borran la entidad y su relación'
                  : `borran la entidad y sus ${degreeOf(node.id)} relaciones`}{' '}
                del grafo y de los vectores. Los documentos no cambian. No se puede deshacer.
              </>
            }
            onConfirm={() => remove(node.id)}
          />
        </>
      )}
    </div>
  )
}

/** Aviso en mitad del lienzo cuando no hay grafo que enseñar. */
function StageNote({
  failed,
  title,
  action,
  children
}: {
  failed?: boolean
  title: string
  action: ReactNode
  children: ReactNode
}) {
  return (
    <div className="stage-note floating stack" role={failed ? 'alert' : undefined}>
      <div className={failed ? 'h3 danger' : 'h3'}>{title}</div>
      <p className="small muted" style={{ margin: 0 }}>
        {children}
      </p>
      <div>{action}</div>
    </div>
  )
}
