import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GraphIcon } from '@/components/GraphIcon'
import { Button } from '@/components/ui'
import { MiniTrace } from '@/features/graph/MiniTrace'
import { traceOf, useAnalysis, useGraph, useGraphWatch, useTypes } from '@/features/graph/state'
import { typeKey, typeName } from '@/features/graph/types'
import { useApp } from '@/lib/store'
import type { Message } from './useConversation'

type Tab = 'entities' | 'relations' | 'chunks'

const cut = (value: unknown, most: number) => {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > most ? `${text.slice(0, most).trimEnd()}…` : text
}

/** Lo que LightRAG ha recuperado para la última pregunta: tablas y dibujo. */
export function Retrieved({ message }: { message: Message }) {
  const { question = '', mode = 'mix', found } = message
  const ws = useApp((s) => s.workspace)
  const setTrace = useGraph((s) => s.setTrace)
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('entities')
  useGraphWatch()
  const { byEntity } = useAnalysis()
  const entities: any[] = useMemo(() => found?.entities || [], [found])
  const relations: any[] = useMemo(() => found?.relationships || [], [found])
  const chunks: any[] = useMemo(() => found?.chunks || [], [found])
  const trace = useMemo(() => traceOf(question, mode, found), [question, mode, found])
  const typeOf = useMemo(() => {
    const m = new Map(entities.map((e) => [e.entity_name || e.entity, e.entity_type || e.type]))
    return (id: string) => m.get(id)
  }, [entities])
  const { color } = useTypes(
    useMemo(() => [...new Set(entities.map((e) => typeKey(e.entity_type || e.type)))], [entities])
  )
  // sin grafo (naive) lo único que hay son fragmentos
  const shown: Tab =
    tab === 'entities' && !entities.length && !relations.length && chunks.length ? 'chunks' : tab
  const tabs: [Tab, string, number][] = [
    ['entities', 'Entidades', entities.length],
    ['relations', 'Relaciones', relations.length],
    ['chunks', 'Fragmentos', chunks.length]
  ]
  const none = {
    entities: 'Este modo no ha recuperado entidades.',
    relations: 'Este modo no ha recuperado relaciones.',
    chunks: 'Este modo no ha recuperado fragmentos.'
  }[shown]
  return (
    <section className="card p16 retrieved" aria-label="Contexto recuperado">
      <div className="data">
        <div role="tablist" aria-label="Contexto recuperado" className="tabs">
          {tabs.map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={shown === id}
              onClick={() => setTab(id)}
            >
              {label} {n}
            </button>
          ))}
        </div>
        <div className="tbl-wrap scroll">
          {!tabs.find(([id]) => id === shown)![2] ? (
            <p className="small muted" style={{ margin: '10px' }}>
              {none}
            </p>
          ) : (
            <table className="tbl" style={{ minWidth: 300 }}>
              {shown === 'entities' && (
                <>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '40%' }}>
                        Entidad
                      </th>
                      <th scope="col" style={{ width: '26%' }}>
                        Tipo
                      </th>
                      <th scope="col" style={{ width: '34%' }}>
                        Comunidad
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {entities.map((e) => {
                      const id = e.entity_name || e.entity
                      const c = byEntity.get(id)
                      return (
                        <tr key={id} title={cut(e.description, 300)}>
                          <th scope="row">{id}</th>
                          <td>
                            <span className="badge">
                              <span
                                className="dot"
                                style={{ background: color(e.entity_type || e.type) }}
                              />
                              {typeName(e.entity_type || e.type)}
                            </span>
                          </td>
                          <td className="muted">{c ? `${c.id} · ${c.name}` : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </>
              )}
              {shown === 'relations' && (
                <>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '56%' }}>
                        Relación
                      </th>
                      <th scope="col" style={{ width: '30%' }}>
                        Palabras clave
                      </th>
                      <th scope="col" className="r" style={{ width: '14%' }}>
                        Peso
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {relations.map((r, k) => (
                      <tr key={k} title={cut(r.description, 300)}>
                        <th scope="row">
                          {r.src_id} — {r.tgt_id}
                        </th>
                        <td className="muted">{r.keywords || '—'}</td>
                        <td className="r mono">{r.weight ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
              {shown === 'chunks' && (
                <>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '34%' }}>
                        Fuente
                      </th>
                      <th scope="col" style={{ width: '66%' }}>
                        Fragmento
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {chunks.map((c, k) => (
                      <tr key={k}>
                        <th scope="row" style={{ overflowWrap: 'anywhere' }}>
                          {c.file_path || c.reference_id}
                        </th>
                        <td className="muted">{cut(c.content, 180)}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
            </table>
          )}
        </div>
      </div>
      <div className="drawing">
        <h2 className="h3">Traza en el grafo</h2>
        {trace.entities.length ? (
          <MiniTrace trace={trace} typeOf={typeOf} color={color} />
        ) : (
          <p className="small muted" style={{ margin: 0 }}>
            {mode === 'naive'
              ? 'El modo naive no usa el grafo: responde solo con fragmentos.'
              : 'Esta pregunta no ha tocado ninguna entidad.'}
          </p>
        )}
        {trace.entities.length > 0 && (
          <Button
            kind="out"
            className="full"
            icon={<GraphIcon size={16} />}
            onClick={() => {
              setTrace(ws, trace)
              navigate('/')
            }}
          >
            Abrir en el grafo
          </Button>
        )}
      </div>
    </section>
  )
}
