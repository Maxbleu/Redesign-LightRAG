import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, lightrag } from '@/lib/api'
import { errText } from '@/lib/errors'
import { useApp } from '@/lib/store'
import type { KnowledgeGraph } from '@/lib/types'
import { relationKey } from './trace'

/** Nombres por petición de /graph/subgraph. */
const MOST_NAMES = 2000

/** Parte del grafo que se pide: desde una entidad (o `*`, todo), a cuántos saltos y con cuántos nodos como mucho. */
export type Part = { root: string; depth: number; most: number }

/** Lo que hay cargado en el lienzo: lo que pide la dirección, más lo que se va trayendo después. */
export function useGraphData({ root, depth, most }: Part) {
  const ws = useApp((s) => s.workspace)
  const epoch = useApp((s) => s.epoch)
  /** Si cambia, lo que había ya no vale y se empieza de cero. */
  const key = `${ws}|${epoch}|${root}|${depth}|${most}`
  const [loaded, setLoaded] = useState<{ key: string; graph: KnowledgeGraph } | null>(null)
  const graph = loaded?.key === key ? loaded.graph : null
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState<{ asked: string; text: string } | null>(null)
  const asked = `${key}|${attempt}`
  const error = failed?.asked === asked ? failed.text : null

  useEffect(() => {
    let alive = true
    lightrag
      .graphs(root, depth, most)
      .then((found) => alive && setLoaded({ key, graph: found }))
      .catch((e) => alive && setFailed({ asked, text: errText(e) }))
    return () => {
      alive = false
    }
  }, [key, root, depth, most, asked])

  const entities = useMemo(() => new Map((graph?.nodes || []).map((n) => [n.id, n])), [graph])

  /** Vuelve a pedir lo que ya se ve, más lo que se añada, con las relaciones que haya entre todo ello. */
  const refill = useCallback(
    async (extra: string[], without: string[] = []) => {
      if (!graph) return 0
      const now = new Set(graph.nodes.map((n) => n.id).filter((id) => !without.includes(id)))
      const fresh = extra.filter((id) => !now.has(id))
      const next = await api.subgraph([...fresh, ...now].slice(0, MOST_NAMES))
      const ids = new Set(next.nodes.map((n) => n.id))
      let { nodes, edges } = next
      if (now.size + fresh.length > MOST_NAMES) {
        // no caben todas en una petición: las demás se quedan como estaban
        const pairs = new Set(edges.map((e) => relationKey(e.source, e.target)))
        nodes = [...nodes, ...graph.nodes.filter((n) => !ids.has(n.id) && !without.includes(n.id))]
        edges = [
          ...edges,
          ...graph.edges.filter((e) => !pairs.has(relationKey(e.source, e.target)))
        ]
      }
      setLoaded({ key, graph: { nodes, edges } })
      return fresh.filter((id) => ids.has(id)).length
    },
    [graph, key]
  )

  /** Trae al lienzo entidades que no estaban, sin perder lo que ya se veía. Dice cuántas han llegado. */
  const bring = useCallback(
    async (names: string[]) => {
      const missing = names.filter((name) => !entities.has(name))
      return missing.length ? refill(missing) : 0
    },
    [entities, refill]
  )

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  return { key, graph, entities, error, retry, refill, bring }
}
