/** Lo que comparten el lienzo, la búsqueda y la consulta: comunidades, tipos de entidad y traza. */
import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { local } from '@/lib/storage'
import { useApp } from '@/lib/store'
import type { Analysis, Community, GraphStats } from '@/lib/types'
import { typeColor, type TypeColor, typeKey, typeSlots } from './types'

export type Tune = {
  /** Louvain en el servidor: más alta, más comunidades y más pequeñas. */
  resolution: number
  /** Dibujo: cuánto se junta cada comunidad y se separa del resto. */
  cohesion: number
}
export const DEFAULT_TUNE: Tune = { resolution: 1, cohesion: 0.6 }

/** Lo que LightRAG recupera para una pregunta. No es lo que el modelo acaba citando en la respuesta. */
export type Trace = { q: string; mode: string; entities: string[]; relations: [string, string][] }

const TUNE_KEY = 'GR-GRAPH-TUNE'
const readTunes = () => local.getJson<Record<string, Partial<Tune>>>(TUNE_KEY, {})

type State = {
  tunes: Record<string, Partial<Tune>>
  /** sube cuando cambia el grafo: al editarlo aquí o al ver que ha cambiado desde fuera */
  revision: number
  analysis: { key: string; ws: string; data: Analysis | null; error: string | null }
  stats: { key: string; ws: string; data: GraphStats | null }
  trace: { ws: string; data: Trace } | null
  setTune: (ws: string, patch: Partial<Tune>) => void
  setTrace: (ws: string, data: Trace | null) => void
  touch: () => void
  /** el grafo es otro: con estos contadores ya leídos, faltan las comunidades */
  changed: (ws: string, stats: GraphStats) => void
}

const statsKey = (ws: string, epoch: number, revision: number) => `${ws}|${epoch}|${revision}`

export const useGraph = create<State>((set, get) => ({
  tunes: readTunes(),
  revision: 0,
  analysis: { key: '', ws: '', data: null, error: null },
  stats: { key: '', ws: '', data: null },
  trace: null,
  setTune: (ws, patch) => {
    const tunes = { ...get().tunes, [ws]: { ...get().tunes[ws], ...patch } }
    local.setJson(TUNE_KEY, tunes)
    set({ tunes })
  },
  setTrace: (ws, data) => set({ trace: data ? { ws, data } : null }),
  touch: () => set({ revision: get().revision + 1 }),
  changed: (ws, data) => {
    const revision = get().revision + 1
    set({ revision, stats: { key: statsKey(ws, useApp.getState().epoch, revision), ws, data } })
  }
}))

export function useTune(): Tune {
  const ws = useApp((s) => s.workspace)
  const saved = useGraph((s) => s.tunes[ws])
  return useMemo(() => ({ ...DEFAULT_TUNE, ...saved }), [saved])
}

const asked = new Set<string>()

/** Comunidades de todo el workspace. Mientras llegan las nuevas se siguen viendo las anteriores. */
export function useAnalysis(enabled = true) {
  const ws = useApp((s) => s.workspace)
  const epoch = useApp((s) => s.epoch)
  const revision = useGraph((s) => s.revision)
  const { resolution } = useTune()
  const state = useGraph((s) => s.analysis)
  const key = `${ws}|${resolution}|${epoch}|${revision}`
  useEffect(() => {
    if (!enabled || useGraph.getState().analysis.key === key || asked.has('a' + key)) return
    asked.add('a' + key)
    api
      .communities(resolution)
      .then((data) => useGraph.setState({ analysis: { key, ws, data, error: null } }))
      .catch((e) => useGraph.setState({ analysis: { key, ws, data: null, error: errText(e) } }))
      .finally(() => asked.delete('a' + key))
  }, [enabled, key, ws, resolution])
  const data = state.ws === ws ? state.data : null
  const byEntity = useMemo(() => {
    const m = new Map<string, Community>()
    data?.communities.forEach((c) => c.nodes.forEach((n) => m.set(n, c)))
    return m
  }, [data])
  return {
    analysis: data,
    byEntity,
    ready: state.key === key,
    error: state.key === key ? state.error : null
  }
}

/** Contadores y tipos del workspace, con un color fijo por tipo en todas las pantallas. */
export function useTypes(extra?: string[]): {
  stats: GraphStats | null
  ready: boolean
  color: TypeColor
  types: string[]
} {
  const ws = useApp((s) => s.workspace)
  const epoch = useApp((s) => s.epoch)
  const theme = useApp((s) => s.theme)
  const revision = useGraph((s) => s.revision)
  const state = useGraph((s) => s.stats)
  const key = statsKey(ws, epoch, revision)
  useEffect(() => {
    if (useGraph.getState().stats.key === key || asked.has('s' + key)) return
    asked.add('s' + key)
    api
      .stats()
      .then((data) => useGraph.setState({ stats: { key, ws, data } }))
      .catch(() => useGraph.setState({ stats: { key, ws, data: null } }))
      .finally(() => asked.delete('s' + key))
  }, [key, ws])
  const stats = state.ws === ws ? state.data : null
  const more = (extra || []).join('\n')
  return useMemo(() => {
    const types = [
      ...new Set(
        [...(stats?.types.map((t) => t.type) || []), ...more.split('\n').filter(Boolean)].map(
          typeKey
        )
      )
    ]
    return { stats, ready: state.key === key, color: typeColor(typeSlots(types), theme), types }
  }, [stats, more, theme, state.key, key])
}

/** Cada cuánto se mira si el grafo ha cambiado. Con muchos puntos en el lienzo, menos: repartirlos cuesta. */
const watchEvery = (nodes: number) => 5000 + 10 * nodes

/**
 * El grafo también cambia desde fuera: la ingesta, n8n o cualquier llamada a la API. Al entrar en una página se compara
 * su versión con la última conocida y, si se da `canvas`, se sigue mirando mientras esté a la vista: primero se
 * recarga el lienzo y después los contadores y las comunidades.
 */
export function useGraphWatch(canvas?: {
  reload: () => Promise<void>
  nodes: number
  paused: boolean
}) {
  const ws = useApp((s) => s.workspace)
  const epoch = useApp((s) => s.epoch)
  const latest = useRef(canvas)
  useEffect(() => {
    latest.current = canvas
  })
  const live = !!canvas
  useEffect(() => {
    let timer = 0
    let turn = 0
    let alive = true
    const look = async () => {
      const mine = ++turn
      clearTimeout(timer)
      const known = () => {
        const { stats } = useGraph.getState()
        return stats.ws === ws ? stats.data : null
      }
      const quiet = () => !document.hidden && !latest.current?.paused
      if (known() && quiet()) {
        try {
          const now = await api.stats()
          if (alive && mine === turn && quiet() && known()?.version !== now.version) {
            await latest.current?.reload()
            if (alive) useGraph.getState().changed(ws, now)
          }
        } catch {
          /* se vuelve a mirar en la próxima vuelta */
        }
      }
      if (alive && live && mine === turn)
        timer = window.setTimeout(look, watchEvery(latest.current?.nodes || 0))
    }
    look()
    const back = () => {
      if (live && !document.hidden) look()
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      alive = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [ws, epoch, live])
}

/** Respuesta de /query/data → traza. */
export function traceOf(q: string, mode: string, result: any): Trace {
  const data = result?.data || result || {}
  const entities = (data.entities || [])
    .map((e: any) => e.entity_name || e.entity || e.name)
    .filter(Boolean)
  const relations = (data.relationships || [])
    .map((r: any) => [r.src_id || r.source, r.tgt_id || r.target])
    .filter((r: any[]) => r[0] && r[1])
  return { q, mode, entities: [...new Set<string>(entities)], relations }
}
